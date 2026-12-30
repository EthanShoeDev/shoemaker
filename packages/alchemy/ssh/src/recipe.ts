import { UserFacingError } from 'alchemy/UserFacingError';
import * as Arr from 'effect/Array';
import * as Clock from 'effect/Clock';
import * as Context from 'effect/Context';
import * as Data from 'effect/Data';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Formatter from 'effect/Formatter';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Schedule from 'effect/Schedule';
import * as Schema from 'effect/Schema';

import { Client } from './client.ts';
import type { ExecError } from './errors.ts';

export type Mode = 'apply' | 'check';

/** A value in a dry-run report: JSON, where a field may be absent. */
export type ReportValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlyArray<ReportValue>
  | { readonly [field: string]: ReportValue };

/** The state a step reports for a dry run: each step names its own fields. */
export type Json = Readonly<Record<string, ReportValue>>;

/**
 * What a step's read-only `check` found: converged (with the step's output),
 * or diverged, with the current and desired state a dry run reports.
 */
export type Check<Out> =
  | { readonly converged: true; readonly output: Out }
  | {
      readonly converged: false;
      readonly current: Json;
      readonly desired: Json;
    };

export const converged = <Out>(output: Out): Check<Out> => ({
  converged: true,
  output,
});

export const diverged = (current: Json, desired: Json): Check<never> => ({
  converged: false,
  current,
  desired,
});

/** What `apply` did. `Skipped` means it decided no change was needed. */
export type Outcome<Out> = Data.TaggedEnum<{
  Applied: { readonly output: Out };
  Skipped: { readonly output: Out };
}>;

interface OutcomeDefinition extends Data.TaggedEnum.WithGenerics<1> {
  readonly taggedEnum: Outcome<this['A']>;
}

const Outcome = Data.taggedEnum<OutcomeDefinition>();

export const applied = <Out>(output: Out) => Outcome.Applied({ output });

export const skipped = <Out>(output: Out) => Outcome.Skipped({ output });

/** A command exited non-zero, or the host's state could not be read. */
export class StepFailed extends Schema.TaggedError<
  StepFailed,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/recipe/StepFailed', {
  message: Schema.String,
  kind: Schema.String,
  /** The step's name (`name` itself is `Error.name`). */
  step: Schema.String,
  command: Schema.optional(Schema.String),
  code: Schema.optional(Schema.Finite),
  stdout: Schema.optional(Schema.String),
  stderr: Schema.optional(Schema.String),
}) {}

export class StepTimeout extends Schema.TaggedError<
  StepTimeout,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/recipe/StepTimeout', {
  message: Schema.String,
  kind: Schema.String,
  step: Schema.String,
  phase: Schema.Literals(['check', 'apply']),
  timeout: Schema.String,
}) {}

/** The vars did not decode against the recipe's schema. */
export class VarsInvalid extends Schema.TaggedError<
  VarsInvalid,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/recipe/VarsInvalid', {
  message: Schema.String,
  recipe: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

export class HandlerUnknown extends Schema.TaggedError<
  HandlerUnknown,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/ssh/src/recipe/HandlerUnknown', {
  message: Schema.String,
  handler: Schema.String,
  step: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

export type StepError = StepFailed | StepTimeout | ExecError;

export interface StepPolicy {
  /** Per phase. */
  timeout?: Duration.Input | undefined;
  /** Extra `check` attempts after a lost session. @default 2 */
  retries?: number | undefined;
}

/**
 * One idempotent operation. `check` is read-only and decides whether the host
 * already matches; `apply` converges it, after which `check` must report
 * converged.
 */
export interface Step<Out> {
  readonly kind: string;
  readonly name: string;
  readonly check: Effect.Effect<Check<Out>, StepError, Client>;
  readonly apply: Effect.Effect<Outcome<Out>, StepError, Client>;
  readonly notify?: ReadonlyArray<string> | undefined;
  readonly policy?: StepPolicy | undefined;
  /**
   * Re-run `check` after `apply` and fail when the host still diverges. Off
   * for imperative steps, whose `check` diverges by design.
   * @default true
   */
  readonly verify?: boolean | undefined;
}

export type StepStatus = 'ok' | 'changed' | 'wouldChange';

export interface StepReport {
  readonly kind: string;
  readonly name: string;
  readonly status: StepStatus;
  readonly durationMs: number;
  readonly diff?: {
    readonly current: Json;
    readonly desired: Json;
  };
}

export interface StepResult<Out> {
  readonly status: StepStatus;
  readonly changed: boolean;
  /** Absent after a dry-run `wouldChange`. */
  readonly output: Out | undefined;
}

export interface Facts {
  readonly distroId: string;
  readonly distroVersion: string;
  readonly arch: string;
  readonly initSystem: 'systemd' | undefined;
  readonly pkgManager: 'apt' | 'dnf' | undefined;
}

export interface RecipeRun {
  readonly mode: Mode;
  readonly facts: Effect.Effect<Facts, ExecError>;
  readonly report: (report: StepReport) => Effect.Effect<void>;
  readonly notify: (
    handlers: ReadonlyArray<string>,
    step: string,
  ) => Effect.Effect<void, HandlerUnknown>;
  /** Run every handler notified so far, once each, in declaration order. */
  readonly flush: Effect.Effect<void, StepError | HandlerUnknown>;
}

export class RunContext extends Context.Service<RunContext, RecipeRun>()(
  'shoemaker-alchemy/ssh/src/recipe/RunContext',
) {}

const withTimeout = <A, E, R>(
  step: Step<unknown>,
  phase: 'check' | 'apply',
  self: Effect.Effect<A, E, R>,
): Effect.Effect<A, E | StepTimeout, R> => {
  const timeout = step.policy?.timeout;

  if (timeout === undefined) return self;
  const formatted = Duration.format(Duration.fromInputUnsafe(timeout));

  return self.pipe(
    Effect.timeoutOrElse({
      duration: timeout,
      orElse: () =>
        Effect.fail(
          StepTimeout.make({
            message: `${step.kind}[${step.name}] ${phase} did not finish within ${formatted}`,
            kind: step.kind,
            step: step.name,
            phase,
            timeout: formatted,
          }),
        ),
    }),
  );
};

const redactDeep = (
  redact: (value: string) => string,
  value: ReportValue,
): ReportValue => {
  if (Predicate.isString(value)) return redact(value);

  if (Predicate.isReadonlyObject(value)) return redactRecord(redact, value);

  // What is left that is an object is an array.
  return Predicate.isNotNullish(value) && Predicate.isObjectKeyword(value)
    ? Arr.map(value, (entry) => redactDeep(redact, entry))
    : value;
};

const redactRecord = (redact: (value: string) => string, record: Json): Json =>
  Rec.map(record, (entry) => redactDeep(redact, entry));

const redactError = <E extends { readonly _tag: string }>(
  redact: (value: string) => string,
  error: E,
) =>
  Schema.is(StepFailed)(error)
    ? StepFailed.make({
        message: redact(error.message),
        kind: error.kind,
        step: redact(error.step),
        command:
          error.command === undefined || error.command === ''
            ? error.command
            : redact(error.command),
        code: error.code,
        stdout:
          error.stdout === undefined || error.stdout === ''
            ? error.stdout
            : redact(error.stdout),
        stderr:
          error.stderr === undefined || error.stderr === ''
            ? error.stderr
            : redact(error.stderr),
      })
    : error;

/**
 * Run one step: `check`, then `apply` if the host diverged and the run is not
 * a dry run. Only `check` is retried on a lost session: a session lost during
 * `apply` may leave the command running on the host, so running it again
 * could start a second copy.
 */
export const execute = Effect.fn('Ssh.step')(function* <Out>(step: Step<Out>) {
  const ctx = yield* RunContext;
  const { redact } = yield* Client;
  const name = redact(step.name);
  const label = `${step.kind}[${name}]`;
  yield* Effect.annotateCurrentSpan({ kind: step.kind, step: name });
  const started = yield* Clock.monotonicTimeNanos;

  const report = (
    status: StepStatus,
    diff?: Check<Out> & { converged: false },
  ) =>
    Effect.gen(function* () {
      const now = yield* Clock.monotonicTimeNanos;

      const entry = {
        kind: step.kind,
        name,
        status,
        durationMs: Math.round(
          Duration.toMillis(Duration.nanos(now - started)),
        ),
      };

      yield* ctx.report(
        diff === undefined
          ? entry
          : {
              ...entry,
              diff: {
                current: redactRecord(redact, diff.current),
                desired: redactRecord(redact, diff.desired),
              },
            },
      );
    });

  const check = withTimeout(step, 'check', step.check).pipe(
    Effect.retry({
      while: Predicate.isTagged(
        'shoemaker-alchemy/ssh/src/errors/ConnectionLost',
      ),
      schedule: Schedule.exponential('1 second').pipe(
        Schedule.jittered,
        Schedule.upTo({ times: step.policy?.retries ?? 2 }),
      ),
    }),
  );

  const converge = Effect.gen(function* () {
    const before = yield* check;

    if (before.converged) {
      yield* report('ok');

      return { status: 'ok', changed: false, output: before.output } as const;
    }

    if (ctx.mode === 'check') {
      yield* report('wouldChange', before);

      if ((step.notify?.length ?? 0) > 0)
        yield* ctx.notify(step.notify ?? [], label);

      return {
        status: 'wouldChange',
        changed: true,
        output: undefined,
      } as const;
    }

    const outcome = yield* withTimeout(step, 'apply', step.apply);

    if (Outcome.$is('Skipped')(outcome)) {
      yield* report('ok');

      return {
        status: 'ok',
        changed: false,
        output: outcome.output,
      } as const;
    }

    if (step.verify !== false) {
      const after = yield* check;

      if (!after.converged) {
        return yield* StepFailed.make({
          message: `${label} still diverges after apply: ${Formatter.format(after.current)} → ${Formatter.format(after.desired)}`,
          kind: step.kind,
          step: step.name,
        });
      }
    }

    yield* report('changed', before);

    if ((step.notify?.length ?? 0) > 0)
      yield* ctx.notify(step.notify ?? [], label);

    return {
      status: 'changed',
      changed: true,
      output: outcome.output,
    } as const;
  });

  return yield* converge.pipe(
    Effect.mapError((error) => redactError(redact, error)),
  );
});

export type Handler = Effect.Effect<
  unknown,
  StepError | HandlerUnknown,
  Client | RunContext
>;

/** A vars schema that decodes without services. */
export type VarsSchema = Schema.Top & { readonly DecodingServices: never };

export interface RecipeDefinition<S extends VarsSchema> {
  /** The recipe module's URL: always `import.meta.url`. */
  readonly main: string;
  /** Unique within its module. */
  readonly name: string;
  readonly vars: S;
  /**
   * Run once each, in declaration order, when notified by a changed step. A
   * function receives the decoded vars.
   */
  readonly handlers?:
    | Record<string, Handler>
    | ((vars: S['Type']) => Record<string, Handler>)
    | undefined;
  readonly run: (
    vars: S['Type'],
  ) => Effect.Effect<void, StepError | HandlerUnknown, Client | RunContext>;
}

/**
 * A recipe is code, not state: as a class instance it is passed through
 * props untouched and never persisted. `Ssh.Provision` records its `name` and
 * module path to load it again for a dry run.
 */
export class Recipe<S extends VarsSchema> {
  readonly _tag = 'Ssh.Recipe';
  constructor(readonly definition: RecipeDefinition<S>) {}
  get name() {
    return this.definition.name;
  }
  get main() {
    return this.definition.main;
  }
}

/**
 * Define a recipe in its own module and export it.
 *
 * @example
 * export const Web = Ssh.make({ main: import.meta.url, name: "web", vars, run });
 */
export const make = <S extends VarsSchema>(
  definition: RecipeDefinition<S>,
): Recipe<S> => new Recipe(definition);

export const isRecipe = (value: unknown): value is Recipe<VarsSchema> =>
  Predicate.isTagged(value, 'Ssh.Recipe');

export type RunError = VarsInvalid | HandlerUnknown | StepError;

export interface RunSummary {
  readonly steps: ReadonlyArray<StepReport>;
  readonly ok: number;
  readonly changed: number;
  /** Steps (and handlers) a dry run found would change, as `kind[name]`. */
  readonly pending: ReadonlyArray<string>;
}

/** Run the handlers notified so far, now. Ansible's `flush_handlers`. */
export const flushHandlers: Effect.Effect<
  void,
  StepError | HandlerUnknown,
  RunContext
> = Effect.flatMap(RunContext, (ctx) => ctx.flush);

/** The host's facts, probed once per run. */
export const facts: Effect.Effect<Facts, ExecError, RunContext> =
  Effect.flatMap(RunContext, (ctx) => ctx.facts);
