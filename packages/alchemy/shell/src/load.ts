import * as Alchemist from 'alchemy/Alchemist';
import type { SecretsServices } from 'alchemy/Secrets/Provider';
import { UserFacingError } from 'alchemy/UserFacingError';
import * as Arr from 'effect/Array';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Layer from 'effect/Layer';
import * as Match from 'effect/Match';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import type { Collection } from '../../secrets/src/secret.ts';
import {
  entryLayer,
  importEntrypoint,
  isProcessEnvEntry,
  resolveEntries,
  secretsServices,
  validateStage,
} from '../../stack-secrets/src/load.ts';

export class UnloadedSecretError extends Schema.TaggedError<
  UnloadedSecretError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/shell/src/load/UnloadedSecretError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

export class InvalidTimeoutError extends Schema.TaggedError<
  InvalidTimeoutError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/shell/src/load/InvalidTimeoutError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

export class LoadTimeoutError extends Schema.TaggedError<
  LoadTimeoutError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/shell/src/load/LoadTimeoutError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

const SHORT_UNITS: Readonly<Record<string, Duration.Unit>> = {
  ms: 'millis',
  s: 'seconds',
  m: 'minutes',
};

const SHORT_DURATION = /^(\d+(?:\.\d+)?)(ms|s|m)$/;

/**
 * `--timeout`'s value: `5s`, `500ms` or `2m`, or any Effect duration string
 * (`5 seconds`). It must be positive and finite.
 */
export const parseTimeout = Effect.fn('alchemyShell.parseTimeout')(function* (
  value: string,
) {
  const trimmed = Str.trim(value);
  const short = SHORT_DURATION.exec(trimmed);
  const unit = short?.[2] === undefined ? undefined : SHORT_UNITS[short[2]];

  const input =
    short === null || unit === undefined ? trimmed : `${short[1]} ${unit}`;

  const duration = Option.filter(
    // SAFETY: Duration.fromInput parses any string at run time and returns None for one it can't read; the cast only widens the string to its input type
    Duration.fromInput(input as Duration.Input),
    (d) => Duration.isPositive(d) && Duration.isFinite(d),
  );

  if (Option.isNone(duration)) {
    return yield* InvalidTimeoutError.make({
      message: `--timeout must be a positive duration such as 5s, 500ms or 2m, not '${value}'`,
    });
  }

  return duration.value;
});

/**
 * `--only`'s value: comma-separated names, each once. A list that names
 * nothing fails here, before the stack loads, so a slow backend can't delay
 * the error.
 */
export const parseOnly = Effect.fn('alchemyShell.parseOnly')(function* (
  value: string,
) {
  const names = Arr.dedupe(
    Arr.filter(Arr.map(Str.split(value, ','), Str.trim), Str.isNonEmpty),
  );

  if (names.length === 0) {
    return yield* UnloadedSecretError.make({
      message:
        '--only names no value; list the values to pass, comma-separated',
    });
  }

  return names;
});

/** Snapshot of the current process environment with undefined values stripped. */
export const readProcessEnv = (): Record<string, string> =>
  Record.filter(process.env, Predicate.isNotUndefined);

/** A shell variable's value, when it is set and not empty. */
const nonEmpty = (value: string | undefined) =>
  Option.filter(Option.fromNullishOr(value), Str.isNonEmpty);

/** Alchemy's `dev_$USER` default stage name, sanitized for physical names. */
export const defaultDevStage = (
  shellEnv: Readonly<Record<string, string>>,
): string => {
  const user = nonEmpty(shellEnv.USER).pipe(
    Option.orElse(() => nonEmpty(shellEnv.USERNAME)),
    Option.getOrElse(() => 'unknown'),
  );

  const safe = Function.pipe(
    user,
    Str.replaceAll(/[^a-z0-9_-]+/gi, '-'),
    Str.replaceAll(/^-+|-+$/g, ''),
  );

  return `dev_${Str.isNonEmpty(safe) ? safe : 'unknown'}`;
};

/**
 * Resolve the target stage: `--stage` wins, then `$ALCHEMY_STAGE` from the
 * shell environment, then `dev_$USER`. Rejects names that fail Alchemy's
 * stage pattern.
 */
export const resolveStage = Effect.fn('alchemyShell.resolveStage')(
  function* (options: {
    readonly stage?: string | undefined;
    readonly shellEnv?: Readonly<Record<string, string>> | undefined;
  }) {
    const shellEnv = options.shellEnv ?? readProcessEnv();

    if (options.stage !== undefined)
      return yield* validateStage(options.stage, '--stage');
    const configured = shellEnv.ALCHEMY_STAGE;

    if (configured !== undefined && configured !== '') {
      return yield* validateStage(configured, '$ALCHEMY_STAGE');
    }

    return defaultDevStage(shellEnv);
  },
);

/** How many numbers are tried at each end of a numbered name's range. */
const NUMBERED_SPAN = 10_000;

/**
 * The numbers `KEY_1`, `KEY_2`… may end in. A provider gives only the highest,
 * which a date (`KEY_20240101`) puts in the millions, so a long range is tried
 * at its two ends: small counters, and dates near the latest one.
 */
const numberedKeys = (length: number) =>
  Arr.map(
    length <= NUMBERED_SPAN * 2
      ? Arr.makeBy(length, Function.identity)
      : [
          ...Arr.range(0, NUMBERED_SPAN - 1),
          ...Arr.range(length - NUMBERED_SPAN, length - 1),
        ],
    String,
  );

/**
 * Walk an env-style `ConfigProvider` trie back into a flat `KEY=VALUE` record,
 * as `alchemy/Secrets/Log.ts`'s `envKeys` does, plus the numbered names it
 * leaves out. Unwalkable providers yield
 * nothing and log at debug.
 */
export const walkEnvProvider = (provider: ConfigProvider.ConfigProvider) => {
  const walk = (
    path: ReadonlyArray<string>,
  ): Effect.Effect<
    ReadonlyArray<readonly [string, string]>,
    ConfigProvider.SourceError
  > =>
    Effect.gen(function* () {
      const node = yield* provider.load(path);

      if (node === undefined) return [];
      const name = Arr.join(path, '_');

      const keys = Match.valueTags(node, {
        Value: () => [],
        Array: ({ length }) => numberedKeys(length),
        Record: (record) => [...record.keys],
      });

      const children = yield* Effect.forEach(
        keys,
        (key) => walk([...path, key]),
        { concurrency: 1 },
      );

      return [
        ...(node.value === undefined ? [] : [[name, node.value] as const]),
        ...Arr.flatten(children),
      ];
    });

  return walk([]).pipe(
    Effect.map((entries) => {
      const record: Record<string, string> = {};

      for (const [key, value] of entries) {
        if (key.length > 0) record[key] = value;
      }

      return record;
    }),
    Effect.catch((error) =>
      Effect.logDebug('shell.secret_keys_unlisted').pipe(
        Effect.annotateLogs({ reason: error.message }),
        Effect.as(Record.empty<string, string>()),
      ),
    ),
  );
};

export interface LoadStackSecretsOptions {
  readonly entrypoint?: string | undefined;
  readonly stage?: string | undefined;
  readonly profile?: string | undefined;
  /** Override the shell environment (used in tests; defaults to `process.env`). */
  readonly shellEnv?: Readonly<Record<string, string>> | undefined;
}

/**
 * What a store's calls may need: what a `secrets` entry may (Alchemy's
 * `SecretsServices`). `services` holds the stack's part of it; `runCli`
 * provides the rest.
 */
export type StoreServices = SecretsServices;

/** The services the stack's `secrets` entries built against. */
export type EntryServices = Layer.Success<ReturnType<typeof secretsServices>>;

export interface LoadedStackSecrets {
  readonly stage: string;
  /** Values loaded from non-shell secret providers only (used for masking). */
  readonly loaded: Record<string, string>;
  /** Full merged environment for the child process, including `ALCHEMY_STAGE`. */
  readonly env: Record<string, string>;
  /** The entrypoint's `secretDefinitions` export, when it has one. */
  readonly definitions?: Collection<StoreServices> | undefined;
  /** What the `secrets` entries built against; a store's calls run against the same, so it logs in as loading did. */
  readonly services: Context.Context<EntryServices>;
  /** The profile the load used, for commands that log in again (`set`). */
  readonly profile?: string | undefined;
  /** The stack's name, for building `secretsServices` again. */
  readonly stackName?: string | undefined;
  /** The stack's list names the shell's environment as a source (`Secrets.ProcessEnv`). */
  readonly shellIsSource?: boolean | undefined;
}

/**
 * Import the stack entrypoint, evaluate its `secrets` list for the selected
 * stage, build each entry over an empty base provider in list order, and merge
 * the resulting values with the shell environment. Never builds the stack's
 * `providers` or `state` layers.
 */
export const loadStackSecrets = Effect.fn('alchemyShell.loadStackSecrets')(
  function* (options: LoadStackSecretsOptions = {}) {
    const shellEnv = options.shellEnv ?? readProcessEnv();
    const stage = yield* resolveStage({ stage: options.stage, shellEnv });
    const entrypoint = options.entrypoint ?? Alchemist.DEFAULT_ENTRYPOINT;

    const profile =
      options.profile ??
      Option.getOrUndefined(nonEmpty(shellEnv.ALCHEMY_PROFILE));

    const imported = yield* importEntrypoint(entrypoint);
    const { stackName } = imported;

    // SAFETY: a module the stack imports at runtime has no static type: its store is
    // taken to need no more than a secrets entry may, as `Store` documents.
    const definitions = imported.definitions as
      | Collection<StoreServices>
      | undefined;

    const entries = yield* resolveEntries(imported, stage);

    const services = yield* Layer.build(
      secretsServices(stackName, stage, profile),
    );

    const loaded: Record<string, string> = {};
    const env: Record<string, string> = {};
    let shellIsSource = false;

    if (entries === undefined) {
      Object.assign(env, shellEnv);
    } else {
      let sawProcessEnv = false;

      yield* Effect.forEach(
        entries,
        (entry) =>
          Effect.gen(function* () {
            const built = yield* entryLayer(entry).pipe(
              Layer.fresh,
              Layer.build,
              Effect.provideContext(services),
            );

            const provider = Context.get(built, ConfigProvider.ConfigProvider);
            const values = yield* walkEnvProvider(provider);

            if (isProcessEnvEntry(entry)) {
              sawProcessEnv = true;

              // `ProcessEnv({ disabled: true })` resolves to an empty provider;
              // an enabled `ProcessEnv()` yields the process environment's keys.
              if (!Record.isEmptyRecord(values)) {
                Object.assign(env, shellEnv);
                shellIsSource = true;
              }
            } else {
              Object.assign(loaded, values);
              Object.assign(env, values);
            }
          }),
        { concurrency: 1, discard: true },
      );

      if (!sawProcessEnv) {
        Object.assign(env, shellEnv);
      }
    }

    // A shell value placed after a provider wins, even against an explicit
    // `--stage prod`, so the names it replaced are always shown.
    const overridden = Arr.sort(
      Arr.filter(Record.keys(loaded), (key) => env[key] !== loaded[key]),
      Str.Order,
    );

    env.ALCHEMY_STAGE = stage;

    // Nested alchemy commands use the same profile as the runner.
    if (profile !== undefined) env.ALCHEMY_PROFILE = profile;

    const loadedNames = Arr.sort(Record.keys(loaded), Str.Order);

    yield* Effect.logDebug('shell.secret_keys_loaded').pipe(
      Effect.annotateLogs({ stage, keys: Arr.join(loadedNames, ', ') }),
    );

    yield* Effect.logInfo('shell.secrets_loaded').pipe(
      Effect.annotateLogs({ stage, count: loadedNames.length }),
    );

    if (overridden.length > 0) {
      // The shell environment wins over the stage's values for these.
      yield* Effect.logInfo('shell.secrets_overridden').pipe(
        Effect.annotateLogs({
          stage,
          count: overridden.length,
          keys: Arr.join(overridden, ', '),
        }),
      );
    }

    return {
      stage,
      loaded,
      env,
      definitions,
      services,
      profile,
      shellIsSource,
      stackName,
    } satisfies LoadedStackSecrets;
  },
);

/**
 * Keep only the named loaded values: the child gets the shell environment as
 * it is plus those, and nothing else from the stack (not even
 * `ALCHEMY_STAGE`). A caller that keeps the child's whole environment, as
 * `direnv dump` does, takes in just these. A name the stack did not load fails,
 * so a typo can't leave a value silently unset.
 */
export const selectSecrets = Effect.fn('alchemyShell.selectSecrets')(function* (
  secrets: LoadedStackSecrets,
  requested: ReadonlyArray<string>,
  shellEnv: Readonly<Record<string, string>>,
) {
  const names = [...new Set(requested)];

  if (names.length === 0) {
    return yield* UnloadedSecretError.make({
      message: `--only names no value; list the values stage ${secrets.stage} should pass, comma-separated`,
    });
  }

  const missing = Arr.filter(
    names,
    (name) => !Record.has(secrets.loaded, name),
  );

  if (missing.length > 0) {
    return yield* UnloadedSecretError.make({
      message: `--only names values stage ${secrets.stage} did not load: ${Arr.join(missing, ', ')}`,
    });
  }

  const loaded: Record<string, string> = {};
  const env: Record<string, string> = { ...shellEnv };

  for (const name of names) {
    const value = secrets.loaded[name];
    const merged = secrets.env[name];

    if (value !== undefined) loaded[name] = value;

    if (merged !== undefined) env[name] = merged;
  }

  yield* Effect.logDebug('shell.secrets_passed').pipe(
    Effect.annotateLogs({ keys: Arr.join(names, ', ') }),
  );

  return {
    stage: secrets.stage,
    loaded,
    env,
    definitions: secrets.definitions,
    services: secrets.services,
    profile: secrets.profile,
    shellIsSource: secrets.shellIsSource,
    stackName: secrets.stackName,
  } satisfies LoadedStackSecrets;
});
