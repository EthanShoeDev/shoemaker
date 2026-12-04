import * as Alchemy from "alchemy";
import * as Alchemist from "alchemy/Alchemist";
import { StackModuleLoader } from "alchemy/Alchemist/Entrypoint";
import {
  resolveSecretsOption,
  type Provider as SecretsProvider,
  type SecretsEntry,
  type SecretsLayer,
} from "alchemy/Secrets/Provider";
import { UserFacingError } from "alchemy/UserFacingError";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { isCollection, type Collection } from "../../secrets/src/Secret.ts";

export const STAGE_NAME_PATTERN = /^[a-z0-9]+([-_a-z0-9]+)*$/i;
const PROCESS_ENV_TAG = "alchemy/SecretProvider::ProcessEnv";

export class InvalidStageError extends Data.TaggedError("InvalidStageError")<{
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

export class UnloadedSecretError extends Data.TaggedError("UnloadedSecretError")<{
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

export class InvalidTimeoutError extends Data.TaggedError("InvalidTimeoutError")<{
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

export class LoadTimeoutError extends Data.TaggedError("LoadTimeoutError")<{
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

const SHORT_UNITS: Readonly<Record<string, Duration.Unit>> = { ms: "millis", s: "seconds", m: "minutes" };
const SHORT_DURATION = /^(\d+(?:\.\d+)?)(ms|s|m)$/;

/**
 * `--timeout`'s value: `5s`, `500ms` or `2m`, or any Effect duration string
 * (`5 seconds`). It must be positive and finite.
 */
export const parseTimeout = Effect.fn("alchemyShell.parseTimeout")(function* (value: string) {
  const trimmed = value.trim();
  const short = SHORT_DURATION.exec(trimmed);
  const unit = short?.[2] === undefined ? undefined : SHORT_UNITS[short[2]];
  const input = short === null || unit === undefined ? trimmed : `${short[1]} ${unit}`;
  const duration = Option.filter(
    Duration.fromInput(input as Duration.Input),
    (d) => Duration.isPositive(d) && Duration.isFinite(d),
  );
  if (Option.isNone(duration)) {
    return yield* new InvalidTimeoutError({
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
export const parseOnly = Effect.fn("alchemyShell.parseOnly")(function* (value: string) {
  const names = [
    ...new Set(
      value
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name.length > 0),
    ),
  ];
  if (names.length === 0) {
    return yield* new UnloadedSecretError({
      message: "--only names no value; list the values to pass, comma-separated",
    });
  }
  return names;
});

/** Snapshot of the current process environment with undefined values stripped. */
export const readProcessEnv = (): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
};

/** Alchemy's `dev_$USER` default stage name, sanitized for physical names. */
export const defaultDevStage = (shellEnv: Readonly<Record<string, string>>): string => {
  const user = shellEnv.USER || shellEnv.USERNAME || "unknown";
  const safe = user.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "");
  return `dev_${safe || "unknown"}`;
};

/**
 * Resolve the target stage: `--stage` wins, then `$ALCHEMY_STAGE` from the
 * shell environment, then `dev_$USER`. Rejects names that fail Alchemy's
 * stage pattern.
 */
export const resolveStage = Effect.fn("alchemyShell.resolveStage")(function* (options: {
  readonly stage?: string | undefined;
  readonly shellEnv?: Readonly<Record<string, string>> | undefined;
}) {
  const shellEnv = options.shellEnv ?? readProcessEnv();
  if (options.stage !== undefined) {
    if (!STAGE_NAME_PATTERN.test(options.stage)) {
      return yield* new InvalidStageError({
        message: `Invalid --stage '${options.stage}'. Must match [a-z0-9]+([-_a-z0-9]+)*.`,
      });
    }
    return options.stage;
  }
  const configured = shellEnv.ALCHEMY_STAGE;
  if (configured !== undefined && configured !== "") {
    if (!STAGE_NAME_PATTERN.test(configured)) {
      return yield* new InvalidStageError({
        message: `Invalid $ALCHEMY_STAGE '${configured}'. Must match [a-z0-9]+([-_a-z0-9]+)*.`,
      });
    }
    return configured;
  }
  return defaultDevStage(shellEnv);
});

/**
 * Walk an env-style `ConfigProvider` trie back into a flat `KEY=VALUE` record,
 * matching `alchemy/Secrets/Log.ts`'s `envKeys`. Unwalkable providers yield
 * nothing and log at debug.
 */
export const walkEnvProvider = (provider: ConfigProvider.ConfigProvider) => {
  const walk = (
    path: ReadonlyArray<string>,
  ): Effect.Effect<ReadonlyArray<readonly [string, string]>, ConfigProvider.SourceError> =>
    Effect.gen(function* () {
      const node = yield* provider.load(path);
      if (node === undefined) return [];
      const name = path.join("_");
      if (node._tag === "Value") return [[name, node.value] as const];
      if (node._tag !== "Record") return [];
      const children = yield* Effect.forEach([...node.keys], (key) => walk([...path, key]));
      const own = node.value === undefined ? [] : [[name, node.value] as const];
      return [...own, ...children.flat()];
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
      Effect.logDebug(`Could not enumerate keys from secrets provider: ${error.message}`).pipe(
        Effect.as({} as Record<string, string>),
      ),
    ),
  );
};

const isSecretsProvider = (entry: SecretsEntry): entry is SecretsProvider =>
  "_tag" in entry && "layer" in entry;

const isProcessEnvEntry = (entry: SecretsEntry): boolean =>
  isSecretsProvider(entry) && entry._tag === PROCESS_ENV_TAG;

export const pinnedBaseProvider = (profile: string | undefined): ConfigProvider.ConfigProvider => {
  const pinned = ConfigProvider.fromEnv({
    env: profile === undefined ? {} : { ALCHEMY_PROFILE: profile },
  });
  return ConfigProvider.make((path) =>
    path[0] === "ALCHEMY_PROFILE" ? pinned.load(path) : Effect.succeed(undefined),
  );
};

/**
 * What a `secrets` entry builds against: the stage, a stack spec without
 * resources, an empty auth registry, and a configuration that holds only the
 * pinned profile. A secrets store uses the same, so it logs in as loading does.
 */
export const secretsServices = (stackName: string, stage: string, profile: string | undefined) =>
  Layer.mergeAll(
    Layer.succeed(Alchemy.Stage, stage),
    Layer.succeed(Alchemy.Stack, {
      name: stackName,
      stage,
      resources: {},
      bindings: {},
      actions: {},
    }),
    Layer.succeed(Alchemy.AuthProviders, {}),
    ConfigProvider.layer(pinnedBaseProvider(profile)),
  );

export interface LoadStackSecretsOptions {
  readonly entrypoint?: string | undefined;
  readonly stage?: string | undefined;
  readonly profile?: string | undefined;
  /** Override the shell environment (used in tests; defaults to `process.env`). */
  readonly shellEnv?: Readonly<Record<string, string>> | undefined;
}

export interface LoadedStackSecrets {
  readonly stage: string;
  /** Values loaded from non-shell secret providers only (used for masking). */
  readonly loaded: Record<string, string>;
  /** Full merged environment for the child process, including `ALCHEMY_STAGE`. */
  readonly env: Record<string, string>;
  /** The entrypoint's `secretDefinitions` export, when it has one. */
  readonly definitions?: Collection<unknown> | undefined;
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
export const loadStackSecrets = Effect.fn("alchemyShell.loadStackSecrets")(function* (
  options: LoadStackSecretsOptions = {},
) {
  const shellEnv = options.shellEnv ?? readProcessEnv();
  const stage = yield* resolveStage({ stage: options.stage, shellEnv });
  const entrypoint = options.entrypoint ?? Alchemist.DEFAULT_ENTRYPOINT;
  const profile = options.profile ?? (shellEnv.ALCHEMY_PROFILE || undefined);

  // Keep the module `importStack` imports, so `secretDefinitions` is read
  // from the one evaluation of the entrypoint.
  const loader = yield* StackModuleLoader;
  let module: Readonly<Record<string, unknown>> | undefined;
  const stack = yield* Alchemist.importStack(entrypoint).pipe(
    Effect.provideService(StackModuleLoader, {
      import: (url) =>
        loader.import(url).then((imported) => {
          module = imported;
          return imported;
        }),
    }),
  );
  const exported = module?.secretDefinitions;
  const definitions = isCollection(exported) ? exported : undefined;
  const stackSpec = {
    name: stack.stackName,
    stage,
    resources: {},
    bindings: {},
    actions: {},
  };

  const stackServices = Layer.mergeAll(
    Layer.succeed(Alchemy.Stage, stage),
    Layer.succeed(Alchemy.Stack, stackSpec),
    Layer.succeed(Alchemy.AuthProviders, {}),
  );

  const loaded: Record<string, string> = {};
  const env: Record<string, string> = {};
  let shellIsSource = false;

  if (stack.secrets === undefined) {
    Object.assign(env, shellEnv);
  } else {
    const declared = yield* resolveSecretsOption(stack.secrets).pipe(Effect.provide(stackServices));
    const entries = Array.isArray(declared) ? [...declared] : [declared];
    let sawProcessEnv = false;

    for (const entry of entries) {
      const entryLayer: SecretsLayer = isSecretsProvider(entry) ? entry.layer : entry;
      const base = Layer.mergeAll(stackServices, ConfigProvider.layer(pinnedBaseProvider(profile)));
      const built = yield* Layer.build(Layer.fresh(entryLayer)).pipe(Effect.provide(base));
      const provider = Context.get(built, ConfigProvider.ConfigProvider);
      const values = yield* walkEnvProvider(provider);

      if (isProcessEnvEntry(entry)) {
        sawProcessEnv = true;
        // `ProcessEnv({ disabled: true })` resolves to an empty provider; an
        // enabled `ProcessEnv()` yields the process environment's keys.
        if (Object.keys(values).length > 0) {
          Object.assign(env, shellEnv);
          shellIsSource = true;
        }
      } else {
        Object.assign(loaded, values);
        Object.assign(env, values);
      }
    }

    if (!sawProcessEnv) {
      Object.assign(env, shellEnv);
    }
  }

  // A shell value placed after a provider wins, even against an explicit
  // `--stage prod`, so the names it replaced are always shown.
  const overridden = Object.keys(loaded)
    .filter((key) => env[key] !== loaded[key])
    .sort();

  env.ALCHEMY_STAGE = stage;
  // Nested alchemy commands use the same profile as the runner.
  if (profile !== undefined) env.ALCHEMY_PROFILE = profile;

  const loadedNames = Object.keys(loaded).sort();
  if (loadedNames.length > 0) {
    yield* Effect.logDebug(
      `Loaded secret keys for stage ${stage}: ${loadedNames.join(", ")}`,
    );
  } else {
    yield* Effect.logDebug(`Loaded no secret keys for stage ${stage}`);
  }
  yield* Effect.logInfo(`Loaded ${loadedNames.length} values for stage ${stage}`);
  if (overridden.length > 0) {
    yield* Effect.logInfo(
      `The shell environment overrides ${overridden.length} loaded values for stage ${stage}: ${overridden.join(", ")}`,
    );
  }

  return {
    stage,
    loaded,
    env,
    definitions,
    profile,
    shellIsSource,
    stackName: stack.stackName,
  } satisfies LoadedStackSecrets;
});

/**
 * Keep only the named loaded values: the child gets the shell environment as
 * it is plus those, and nothing else from the stack (not even
 * `ALCHEMY_STAGE`). A caller that keeps the child's whole environment, as
 * `direnv dump` does, takes in just these. A name the stack did not load fails,
 * so a typo can't leave a value silently unset.
 */
export const selectSecrets = Effect.fn("alchemyShell.selectSecrets")(function* (
  secrets: LoadedStackSecrets,
  requested: ReadonlyArray<string>,
  shellEnv: Readonly<Record<string, string>>,
) {
  const names = [...new Set(requested)];
  if (names.length === 0) {
    return yield* new UnloadedSecretError({
      message: `--only names no value; list the values stage ${secrets.stage} should pass, comma-separated`,
    });
  }
  const missing = names.filter((name) => !Object.hasOwn(secrets.loaded, name));
  if (missing.length > 0) {
    return yield* new UnloadedSecretError({
      message: `--only names values stage ${secrets.stage} did not load: ${missing.join(", ")}`,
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
  yield* Effect.logDebug(`Passing only ${names.join(", ")}`);
  return {
    stage: secrets.stage,
    loaded,
    env,
    definitions: secrets.definitions,
    profile: secrets.profile,
    shellIsSource: secrets.shellIsSource,
    stackName: secrets.stackName,
  } satisfies LoadedStackSecrets;
});
