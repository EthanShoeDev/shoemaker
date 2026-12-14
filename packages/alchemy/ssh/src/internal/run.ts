import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import { Client, type ClientShape } from "../Client.ts";
import {
  HandlerUnknown,
  RunContext,
  VarsInvalid,
  type Facts,
  type Mode,
  type Recipe,
  type RunContextShape,
  type StepReport,
  type VarsSchema,
} from "../Recipe.ts";

/*
 * The recipe runner. Not exported from the package: a recipe runs against a
 * real host only through `Ssh.Provision`, so it is deployed, drift-checked and
 * run in CI with the rest of the stack. `Ssh.Testing` runs one against a
 * scripted host.
 */

const probeFacts = Effect.fn("Ssh.facts")(function* (client: Pick<ClientShape, "exec">) {
  const { stdout } = yield* client.exec(
    [
      ". /etc/os-release 2>/dev/null",
      'printf "%s\\n%s\\n" "$ID" "$VERSION_ID"',
      "uname -m",
      "command -v systemctl >/dev/null 2>&1 && echo systemd || echo -",
      "if command -v apt-get >/dev/null 2>&1; then echo apt; elif command -v dnf >/dev/null 2>&1 || command -v yum >/dev/null 2>&1; then echo dnf; else echo -; fi",
    ].join("; "),
  );
  const [distroId = "", distroVersion = "", arch = "", init = "", pkg = ""] = stdout
    .trim()
    .split("\n");
  return {
    distroId,
    distroVersion,
    arch,
    initSystem: init === "systemd" ? "systemd" : undefined,
    pkgManager: pkg === "apt" || pkg === "dnf" ? pkg : undefined,
  } satisfies Facts;
});

export interface RunOptions {
  readonly client: ClientShape;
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
export const run = Effect.fn("Ssh.recipe")(function* <S extends VarsSchema>(
  { definition: recipe }: Recipe<S>,
  options: RunOptions,
) {
  yield* Effect.annotateCurrentSpan({ recipe: recipe.name, mode: options.mode });
  const vars = yield* Schema.decodeUnknownEffect(recipe.vars)(options.vars).pipe(
    Effect.mapError(
      (error) =>
        new VarsInvalid({
          message: `vars for recipe ${recipe.name} do not match its schema: ${error.message}`,
          recipe: recipe.name,
        }),
    ),
  );
  const reports = yield* Ref.make<ReadonlyArray<StepReport>>([]);
  const queued = yield* Ref.make<ReadonlyArray<string>>([]);
  const handlers =
    typeof recipe.handlers === "function" ? recipe.handlers(vars) : (recipe.handlers ?? {});
  const facts = yield* Effect.cached(probeFacts(options.client));

  const report = (entry: StepReport) =>
    Ref.update(reports, (all) => [...all, entry]).pipe(
      Effect.andThen(options.onReport?.(entry) ?? Effect.void),
    );

  const flush = Effect.gen(function* () {
    const names = yield* Ref.getAndSet(queued, []);
    for (const [name, handler] of Object.entries(handlers)) {
      if (!names.includes(name)) continue;
      if (options.mode === "check") {
        yield* report({
          kind: "handler",
          name,
          status: "wouldChange",
          durationMs: 0,
        });
      } else {
        yield* handler.pipe(Effect.withSpan("Ssh.handler", { attributes: { handler: name } }));
      }
    }
  });

  const provide = <A, E>(self: Effect.Effect<A, E, Client | RunContext>): Effect.Effect<A, E> =>
    self.pipe(
      Effect.provideService(Client, options.client),
      Effect.provideService(RunContext, context),
    );

  const context: RunContextShape = {
    mode: options.mode,
    facts,
    report,
    notify: (names, step) =>
      Effect.forEach(names, (name) =>
        name in handlers
          ? Ref.update(queued, (all) => (all.includes(name) ? all : [...all, name]))
          : Effect.fail(
              new HandlerUnknown({
                message: `${step} notifies handler "${name}", which recipe ${recipe.name} does not declare`,
                handler: name,
                step,
              }),
            ),
      ).pipe(Effect.asVoid),
    flush: Effect.suspend(() => provide(flush)),
  };

  yield* provide(recipe.run(vars).pipe(Effect.andThen(flush)));

  const steps = yield* Ref.get(reports);
  return {
    steps,
    ok: steps.filter((step) => step.status === "ok").length,
    changed: steps.filter((step) => step.status === "changed").length,
    pending: steps
      .filter((step) => step.status === "wouldChange")
      .map((step) => `${step.kind}[${step.name}]`),
  };
});
