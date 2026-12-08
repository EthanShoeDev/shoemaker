import * as Alchemist from "alchemy/Alchemist";
import { UserFacingError } from "alchemy/UserFacingError";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import { checkOne, formatFinding, isFailure, type Finding } from "../../secrets/src/Check.ts";
import { TypeId, type Secret } from "../../secrets/src/Secret.ts";
import {
  entryLayer,
  importEntrypoint,
  isProcessEnvEntry,
  pinnedBaseProvider,
  resolveEntries,
  stackServices,
  validateStage,
  type ImportedEntrypoint,
  InvalidStageError,
} from "./Load.ts";

export { InvalidStageError };

/** The stack or one of its `secrets` entries couldn't be loaded. The message never holds a value. */
export class StackSecretsError extends Data.TaggedError("StackSecretsError")<{
  /** The stage being loaded, or `undefined` when the entrypoint itself failed. */
  readonly stage: string | undefined;
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

/** Values a program requires are missing, empty or invalid at the stage. */
export class MissingSecretsError extends Data.TaggedError("MissingSecretsError")<{
  readonly stage: string;
  /** Every failing definition, never a value. */
  readonly findings: ReadonlyArray<Finding>;
  readonly message: string;
}> {
  readonly [UserFacingError] = true;
}

export type LoadError = StackSecretsError | MissingSecretsError | InvalidStageError;

export interface LoaderOptions {
  /**
   * The stack entrypoint, resolved against the current directory as
   * Alchemy's `--config` is. Pass an absolute path for a script that may
   * run from another directory.
   * @default "alchemy.run.ts"
   */
  readonly entrypoint?: string;
  /**
   * The alchemy profile the `secrets` entries log in with. Falls back to the
   * entrypoint's `alchemyProfile` export, then `$ALCHEMY_PROFILE`, then
   * Alchemy's default.
   */
  readonly profile?: string;
}

export interface StageOptions {
  /**
   * Definitions the program needs. They're checked when the stage loads, and
   * every missing, empty or invalid one fails at once, before the program
   * does any work. A definition's `stages` don't exempt it.
   */
  readonly require?: ReadonlyArray<Secret<unknown>>;
}

export interface LayerOptions extends LoaderOptions, StageOptions {
  /** The stage to read, named exactly. It is never defaulted. */
  readonly stage: string;
}

/** Loads a stage's secrets once each, for programs that read more than one stage. */
export class StackSecrets extends Context.Service<
  StackSecrets,
  {
    /** The stage's configuration, after checking `require`. */
    readonly provider: (
      stage: string,
      options?: StageOptions,
    ) => Effect.Effect<ConfigProvider.ConfigProvider, LoadError>;
  }
>()("shoemaker-alchemy/StackSecrets") {}

const messageOf = (error: unknown) =>
  typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
    ? error.message
    : String(error);

/**
 * Run `load` once per key: concurrent callers share one run, and a run that
 * fails, dies or is interrupted is forgotten so a later call loads again.
 */
const memoizeEach = <A, E>(load: (key: string) => Effect.Effect<A, E>) =>
  Effect.map(Ref.make(new Map<string, Deferred.Deferred<A, E>>()), (ref) => (key: string) =>
    Effect.gen(function* () {
      const fresh = yield* Deferred.make<A, E>();
      const [deferred, owner] = yield* Ref.modify(
        ref,
        (map): readonly [readonly [Deferred.Deferred<A, E>, boolean], Map<string, Deferred.Deferred<A, E>>] => {
          const existing = map.get(key);
          return existing === undefined
            ? [[fresh, true], new Map(map).set(key, fresh)]
            : [[existing, false], map];
        },
      );
      if (!owner) return yield* Deferred.await(deferred);
      return yield* load(key).pipe(
        Effect.onExit((exit) =>
          Effect.andThen(
            Exit.isSuccess(exit)
              ? Effect.void
              : Ref.update(ref, (map) => {
                  const next = new Map(map);
                  next.delete(key);
                  return next;
                }),
            Deferred.done(deferred, exit),
          ),
        ),
      );
    }),
  );

/**
 * A stage's configuration, folded from the stack's `secrets` list as a
 * deploy of that stage folds it (`stackConfigLayer`): each entry builds over
 * what the entries before it assembled, and later entries win. The shell is
 * never an entry: `Secrets.ProcessEnv` is dropped and none is appended.
 */
const foldStage = Effect.fn("stackSecrets.foldStage")(function* (
  imported: ImportedEntrypoint,
  stage: string,
  profile: string | undefined,
  scope: Scope.Scope,
) {
  const entries = ((yield* resolveEntries(imported, stage)) ?? []).filter(
    (entry) => !isProcessEnvEntry(entry),
  );
  const pinned = pinnedBaseProvider(profile);
  const pin = (provider: ConfigProvider.ConfigProvider) =>
    ConfigProvider.make((path) => (path[0] === "ALCHEMY_PROFILE" ? pinned : provider).load(path));

  const chain = entries.reduce<Layer.Layer<never, unknown, Layer.Services<ReturnType<typeof stackServices>>>>(
    (below, entry) =>
      entryLayer(entry).pipe(
        Layer.fresh,
        Layer.provide(
          ConfigProvider.layer(Effect.map(ConfigProvider.ConfigProvider, pin)).pipe(Layer.provide(below)),
        ),
      ) as Layer.Layer<never, unknown, Layer.Services<ReturnType<typeof stackServices>>>,
    ConfigProvider.layer(pinned),
  );
  // SAFETY: a `secrets` entry needs the stack services provided here and the
  // Alchemist services the loader captured and provides around this fold.
  const built = yield* (Layer.buildWithScope(chain, scope).pipe(
    Effect.provide(stackServices(imported.stackName, stage)),
  ) as Effect.Effect<Context.Context<never>, unknown>);
  return pin(Context.get(built, ConfigProvider.ConfigProvider));
});

/** Read each required definition's raw value from the stage and fail once for every one that fails. */
const checkRequired = Effect.fn("stackSecrets.checkRequired")(function* (
  provider: ConfigProvider.ConfigProvider,
  stage: string,
  required: ReadonlyArray<Secret<unknown>>,
) {
  const findings = yield* Effect.forEach(required, (secret) => {
    const definition = secret[TypeId];
    return provider.load([definition.name]).pipe(
      Effect.mapError(
        (error) => new StackSecretsError({ stage, message: `Could not read ${definition.name} for stage ${stage}: ${error.message}` }),
      ),
      Effect.flatMap((node) => checkOne(definition, node?.value)),
    );
  });
  const failures = findings.filter(isFailure);
  if (failures.length === 0) return;
  return yield* new MissingSecretsError({
    stage,
    findings: failures,
    message: [
      `Stage ${stage} is missing ${failures.length} required ${failures.length === 1 ? "value" : "values"}:`,
      ...failures.map(formatFinding),
      `Set a value a person holds with: alchemy-shell set NAME --stage ${stage} < file`,
    ].join("\n"),
  });
});

const make = (options: LoaderOptions, shellProfile: string | undefined) =>
  Effect.gen(function* () {
    const scope = yield* Scope.Scope;
    const context = yield* Effect.context<Alchemist.Services>();
    const entrypoint = options.entrypoint ?? Alchemist.DEFAULT_ENTRYPOINT;

    const imported = yield* memoizeEach<ImportedEntrypoint, StackSecretsError>((path: string) =>
      importEntrypoint(path).pipe(
        Effect.mapError((error) => new StackSecretsError({ stage: undefined, message: messageOf(error) })),
        Effect.provide(context),
      ),
    );

    const stages = yield* memoizeEach<ConfigProvider.ConfigProvider, StackSecretsError>((stage: string) =>
      Effect.gen(function* () {
        const stack = yield* imported(entrypoint);
        const profile = options.profile ?? stack.alchemyProfile ?? shellProfile;
        yield* Effect.logDebug(
          `Loading secrets for stage ${stage} of ${stack.stackName}${profile === undefined ? "" : ` with profile ${profile}`}`,
        );
        return yield* foldStage(stack, stage, profile, scope).pipe(
          Effect.mapError(
            (error) => new StackSecretsError({ stage, message: `Could not load secrets for stage ${stage}: ${messageOf(error)}` }),
          ),
          Effect.provide(context),
        );
      }),
    );

    return StackSecrets.of({
      provider: (stage, stageOptions = {}) =>
        Effect.gen(function* () {
          yield* validateStage(stage, "stage");
          const provider = yield* stages(stage);
          yield* checkRequired(provider, stage, stageOptions.require ?? []);
          return provider;
        }),
    });
  });

/**
 * Provides {@link StackSecrets}: each stage is loaded the first time a
 * program asks for it, once, and kept until the program ends.
 *
 * ```ts
 * Effect.gen(function* () {
 *   const from = yield* DatabaseUrl.pipe(StackSecrets.at("prod"));
 *   const to = yield* DatabaseUrl.pipe(StackSecrets.at("staging"));
 * }).pipe(Effect.provide(StackSecrets.loader()));
 * ```
 */
export const loader = (options: LoaderOptions = {}) =>
  Layer.unwrap(
    // `$ALCHEMY_PROFILE` from the program's own configuration, before
    // Alchemy's services replace it inside the loader.
    Effect.map(Config.option(Config.String("ALCHEMY_PROFILE")), (shellProfile) =>
      Layer.effect(StackSecrets, make(options, Option.getOrUndefined(shellProfile))).pipe(
        Layer.provide(Alchemist.layer()),
      ),
    ),
  );

/**
 * Run an effect, a single read or a whole block, against a stage's secrets.
 *
 * ```ts
 * const token = yield* PackageRegistryToken.pipe(StackSecrets.at("prod"));
 * ```
 */
export const at =
  (stage: string, options: StageOptions = {}) =>
  <A, E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E | LoadError, R | StackSecrets> =>
    Effect.gen(function* () {
      const secrets = yield* StackSecrets;
      const provider = yield* secrets.provider(stage, options);
      return yield* Effect.provideService(self, ConfigProvider.ConfigProvider, provider);
    });

/**
 * Replace the program's configuration with one stage's secrets, from the
 * stack entrypoint's `secrets` list. Every `Config` read, a yielded `Secret`
 * included, answers from that stage, never from the shell.
 *
 * ```ts
 * program.pipe(
 *   Effect.provide(StackSecrets.layer({ stage: "prod", require: [MacSigningP12, PackageRegistryToken] })),
 * );
 * ```
 */
export const layer = (options: LayerOptions) =>
  ConfigProvider.layer(
    Effect.gen(function* () {
      const secrets = yield* StackSecrets;
      return yield* secrets.provider(options.stage, { require: options.require ?? [] });
    }),
  ).pipe(Layer.provide(loader(options)));
