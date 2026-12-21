import * as Alchemist from 'alchemy/Alchemist';
import type { SecretsServices } from 'alchemy/Secrets/Provider';
import { UserFacingError } from 'alchemy/UserFacingError';
import * as Arr from 'effect/Array';
import * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Ref from 'effect/Ref';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import { checkOne, formatFinding, isFailure } from '../../secrets/src/check.ts';
import {
  TypeId,
  type Definition,
  type Secret,
} from '../../secrets/src/secret.ts';
import {
  entryLayer,
  importEntrypoint,
  isProcessEnvEntry,
  pinnedBaseProvider,
  resolveEntries,
  stackServices,
  validateStage,
  type ImportedEntrypoint,
  type InvalidStageError,
  type SecretsEntryError,
} from './load.ts';

export { InvalidStageError } from './load.ts';

/** The stack or one of its `secrets` entries couldn't be loaded. The message never holds a value. */
export class StackSecretsError extends Schema.TaggedError<
  StackSecretsError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/stack-secrets/src/stack-secrets/StackSecretsError', {
  /** The stage being loaded, or `undefined` when the entrypoint itself failed. */
  stage: Schema.UndefinedOr(Schema.String),
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/** A `check` finding. Its definition holds code, so only its shape is checked. */
const FindingSchema = Schema.Struct({
  definition: Schema.declare(
    (input): input is Definition =>
      Predicate.hasProperty(input, 'name') &&
      Predicate.hasProperty(input, 'parse') &&
      Predicate.isFunction(input.parse),
  ),
  status: Schema.Literals(['present', 'unset', 'missing', 'empty', 'invalid']),
  reason: Schema.optionalKey(Schema.String),
});

/** Values a program requires are missing, empty or invalid at the stage. */
export class MissingSecretsError extends Schema.TaggedError<
  MissingSecretsError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/stack-secrets/src/stack-secrets/MissingSecretsError', {
  stage: Schema.String,
  /** Every failing definition, never a value. */
  findings: Schema.Array(FindingSchema),
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

export type LoadError =
  | StackSecretsError
  | MissingSecretsError
  | InvalidStageError;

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
>()('shoemaker-alchemy/stack-secrets/src/stack-secrets/StackSecrets') {}

/**
 * Run `load` once per key: concurrent callers share one run, and a run that
 * fails, dies or is interrupted is forgotten so a later call loads again.
 */
const memoizeEach = <A, E>(load: (key: string) => Effect.Effect<A, E>) =>
  Effect.map(
    Ref.make(new Map<string, Deferred.Deferred<A, E>>()),
    (ref) => (key: string) =>
      Effect.gen(function* () {
        const fresh = yield* Deferred.make<A, E>();

        const [deferred, owner] = yield* Ref.modify(
          ref,
          (
            map,
          ): readonly [
            readonly [Deferred.Deferred<A, E>, boolean],
            Map<string, Deferred.Deferred<A, E>>,
          ] => {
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
const foldStage = Effect.fn('stackSecrets.foldStage')(function* (
  imported: ImportedEntrypoint,
  stage: string,
  profile: string | undefined,
  scope: Scope.Scope,
) {
  const entries = Arr.filter(
    (yield* resolveEntries(imported, stage)) ?? [],
    (entry) => !isProcessEnvEntry(entry),
  );

  const pinned = pinnedBaseProvider(profile);

  const pin = (provider: ConfigProvider.ConfigProvider) =>
    ConfigProvider.make((path) =>
      (path[0] === 'ALCHEMY_PROFILE' ? pinned : provider).load(path),
    );

  const base: Layer.Layer<never, SecretsEntryError, SecretsServices> =
    ConfigProvider.layer(pinned);

  const chain = Arr.reduce(entries, base, (below, entry) =>
    entryLayer(entry).pipe(
      Layer.fresh,
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.ConfigProvider.pipe(Effect.map(pin)),
        ).pipe(Layer.provide(below)),
      ),
    ),
  );

  const built = yield* Layer.buildWithScope(chain, scope).pipe(
    Effect.provideContext(stackServices(imported.stackName, stage)),
  );

  return built.pipe(Context.get(ConfigProvider.ConfigProvider), pin);
});

/** Read each required definition's raw value from the stage and fail once for every one that fails. */
const checkRequired = Effect.fn('stackSecrets.checkRequired')(function* (
  provider: ConfigProvider.ConfigProvider,
  stage: string,
  required: ReadonlyArray<Secret<unknown>>,
) {
  const findings = yield* Effect.forEach(
    required,
    (secret) => {
      const definition = secret[TypeId];

      return provider.load([definition.name]).pipe(
        Effect.mapError((error) =>
          StackSecretsError.make({
            stage,
            message: `Could not read ${definition.name} for stage ${stage}: ${error.message}`,
          }),
        ),
        Effect.flatMap((node) => checkOne(definition, node?.value)),
      );
    },
    { concurrency: 1 },
  );

  const failures = Arr.filter(findings, isFailure);

  if (failures.length === 0) return;

  return yield* MissingSecretsError.make({
    stage,
    findings: failures,
    message: Arr.join(
      [
        `Stage ${stage} is missing ${failures.length} required ${failures.length === 1 ? 'value' : 'values'}:`,
        ...Arr.map(failures, formatFinding),
        `Set a value a person holds with: alchemy-shell set NAME --stage ${stage} < file`,
      ],
      '\n',
    ),
  });
});

const make = (options: LoaderOptions, shellProfile: string | undefined) =>
  Effect.gen(function* () {
    const scope = yield* Scope.Scope;
    const context = yield* Effect.context<Alchemist.Services>();
    const entrypoint = options.entrypoint ?? Alchemist.DEFAULT_ENTRYPOINT;

    const imported = yield* memoizeEach<ImportedEntrypoint, StackSecretsError>(
      (path: string) =>
        importEntrypoint(path).pipe(
          Effect.mapError((error) =>
            StackSecretsError.make({
              stage: undefined,
              message: error.message,
            }),
          ),
          Effect.provide(context),
        ),
    );

    const stages = yield* memoizeEach<
      ConfigProvider.ConfigProvider,
      StackSecretsError
    >((stage: string) =>
      Effect.gen(function* () {
        const stack = yield* imported(entrypoint);
        const profile = options.profile ?? stack.alchemyProfile ?? shellProfile;
        yield* Effect.logDebug('stack_secrets.stage_loading').pipe(
          Effect.annotateLogs({
            stage,
            stack: stack.stackName,
            profile: profile ?? '',
          }),
        );

        return yield* foldStage(stack, stage, profile, scope).pipe(
          Effect.mapError((error) =>
            StackSecretsError.make({
              stage,
              message: `Could not load secrets for stage ${stage}: ${error.message}`,
            }),
          ),
          Effect.provide(context),
        );
      }),
    );

    return StackSecrets.of({
      provider: (stage, stageOptions = {}) =>
        Effect.gen(function* () {
          yield* validateStage(stage, 'stage');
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
    Config.String('ALCHEMY_PROFILE').pipe(
      Config.option,
      Effect.map((shellProfile) =>
        Layer.effect(
          StackSecrets,
          make(options, Option.getOrUndefined(shellProfile)),
        ).pipe(Layer.provide(Alchemist.layer())),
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
  <A, E, R>(
    self: Effect.Effect<A, E, R>,
  ): Effect.Effect<A, E | LoadError, R | StackSecrets> =>
    Effect.gen(function* () {
      const secrets = yield* StackSecrets;
      const provider = yield* secrets.provider(stage, options);

      return yield* Effect.provideService(
        self,
        ConfigProvider.ConfigProvider,
        provider,
      );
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

      return yield* secrets.provider(options.stage, {
        require: options.require ?? [],
      });
    }),
  ).pipe(Layer.provide(loader(options)));
