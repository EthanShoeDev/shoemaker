import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Ref from 'effect/Ref';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import { Client, type Session } from '../client.ts';
import {
  HandlerUnknown,
  RunContext,
  VarsInvalid,
  type Facts,
  type Mode,
  type Recipe,
  type RecipeRun,
  type StepReport,
  type VarsSchema,
} from '../recipe.ts';

/*
 * The recipe runner. Not exported from the package: a recipe runs against a
 * real host only through `Ssh.Provision`, so it is deployed, drift-checked and
 * run in CI with the rest of the stack. `Ssh.Testing` runs one against a
 * scripted host.
 */

const probeFacts = Effect.fn('Ssh.facts')(function* (
  client: Pick<Session, 'exec'>,
) {
  const { stdout } = yield* client.exec(
    Arr.join(
      [
        '. /etc/os-release 2>/dev/null',
        'printf "%s\\n%s\\n" "$ID" "$VERSION_ID"',
        'uname -m',
        'command -v systemctl >/dev/null 2>&1 && echo systemd || echo -',
        'if command -v apt-get >/dev/null 2>&1; then echo apt; elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then echo dnf; else echo -; fi',
      ],
      '; ',
    ),
  );

  const [distroId, distroVersion = '', arch = '', init = '', pkg = ''] =
    Str.split(Str.trim(stdout), '\n');

  return {
    distroId,
    distroVersion,
    arch,
    initSystem: init === 'systemd' ? 'systemd' : undefined,
    pkgManager: pkg === 'apt' || pkg === 'dnf' ? pkg : undefined,
  } satisfies Facts;
});

export interface RunOptions {
  readonly client: Session;
  readonly mode: Mode;
  readonly vars: unknown;
  /** Called as each step finishes. */
  readonly onReport?: ((report: StepReport) => Effect.Effect<void>) | undefined;
}

/**
 * Decode the vars, run the recipe against the client, flush the notified
 * handlers, and summarise. In `check` mode notified handlers are reported as
 * pending instead of run.
 */
export const run = Effect.fn('Ssh.recipe')(function* <S extends VarsSchema>(
  { definition: recipe }: Recipe<S>,
  options: RunOptions,
) {
  yield* Effect.annotateCurrentSpan({
    recipe: recipe.name,
    mode: options.mode,
  });

  const vars = yield* Schema.decodeUnknownEffect(recipe.vars)(
    options.vars,
  ).pipe(
    Effect.mapError((error) =>
      VarsInvalid.make({
        message: `vars for recipe ${recipe.name} do not match its schema: ${error.message}`,
        recipe: recipe.name,
      }),
    ),
  );

  const reports = yield* Ref.make<ReadonlyArray<StepReport>>([]);
  const queued = yield* Ref.make<ReadonlyArray<string>>([]);

  const handlers = Predicate.isFunction(recipe.handlers)
    ? recipe.handlers(vars)
    : (recipe.handlers ?? {});

  const facts = yield* Effect.cached(probeFacts(options.client));

  const report = (entry: StepReport) =>
    Ref.update(reports, (all) => [...all, entry]).pipe(
      Effect.andThen(options.onReport?.(entry) ?? Effect.void),
    );

  const flush = Effect.gen(function* () {
    const names = yield* Ref.getAndSet(queued, []);

    yield* Effect.forEach(
      Arr.filter(Rec.toEntries(handlers), ([name]) => names.includes(name)),
      ([name, handler]) =>
        options.mode === 'check'
          ? report({
              kind: 'handler',
              name,
              status: 'wouldChange',
              durationMs: 0,
            })
          : handler.pipe(
              Effect.withSpan('Ssh.handler', {
                attributes: { handler: name },
              }),
            ),
      { concurrency: 1, discard: true },
    );
  });

  const provide = <A, E>(
    self: Effect.Effect<A, E, Client | RunContext>,
  ): Effect.Effect<A, E> =>
    self.pipe(
      Effect.provideService(Client, options.client),
      Effect.provideService(RunContext, context),
    );

  const context: RecipeRun = {
    mode: options.mode,
    facts,
    report,
    notify: (names, step) =>
      Effect.forEach(
        names,
        (name) =>
          name in handlers
            ? Ref.update(queued, (all) =>
                all.includes(name) ? all : [...all, name],
              )
            : Effect.fail(
                HandlerUnknown.make({
                  message: `${step} notifies handler "${name}", which recipe ${recipe.name} does not declare`,
                  handler: name,
                  step,
                }),
              ),
        { concurrency: 1 },
      ).pipe(Effect.asVoid),
    flush: Effect.suspend(() => provide(flush)),
  };

  yield* provide(recipe.run(vars).pipe(Effect.andThen(flush)));

  const steps = yield* Ref.get(reports);

  return {
    steps,
    ok: Arr.filter(steps, (step) => step.status === 'ok').length,
    changed: Arr.filter(steps, (step) => step.status === 'changed').length,
    pending: Arr.map(
      Arr.filter(steps, (step) => step.status === 'wouldChange'),
      (step) => `${step.kind}[${step.name}]`,
    ),
  };
});
