import * as Alchemy from 'alchemy';
import * as Alchemist from 'alchemy/Alchemist';
import { StackModuleLoader } from 'alchemy/Alchemist/Entrypoint';
import {
  resolveSecretsOption,
  type Provider as SecretsProvider,
  type SecretsEntry,
} from 'alchemy/Secrets/Provider';
import { UserFacingError } from 'alchemy/UserFacingError';
import * as Arr from 'effect/Array';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Predicate from 'effect/Predicate';
import * as Schema from 'effect/Schema';

import { isCollection } from '../../secrets/src/secret.ts';

/** Alchemy's stage name pattern (`Cli/commands/flags.ts`). */
export const STAGE_NAME_PATTERN = /^[a-z0-9]+([-_a-z0-9]+)*$/i;

export const PROCESS_ENV_TAG = 'alchemy/SecretProvider::ProcessEnv';

export class InvalidStageError extends Schema.TaggedError<
  InvalidStageError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/stack-secrets/src/load/InvalidStageError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

/** A `secrets` entry failed to build. The message is the entry's own, and never holds a value. */
export class SecretsEntryError extends Schema.TaggedError<
  SecretsEntryError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/stack-secrets/src/load/SecretsEntryError', {
  message: Schema.String,
}) {}

export const isSecretsProvider = (
  entry: SecretsEntry,
): entry is SecretsProvider => '_tag' in entry && 'layer' in entry;

/** The shell's environment as a `secrets` entry (`Secrets.ProcessEnv`). */
export const isProcessEnvEntry = (entry: SecretsEntry): boolean =>
  isSecretsProvider(entry) && entry._tag === PROCESS_ENV_TAG;

/**
 * The entry's layer. Alchemy leaves a provider's failure untyped, so it
 * becomes a {@link SecretsEntryError} here, where it's first seen.
 */
export const entryLayer = (entry: SecretsEntry) =>
  // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- Alchemy's SecretsLayer leaves a provider's failure untyped; this is where it gets a type
  (isSecretsProvider(entry) ? entry.layer : entry).pipe(
    Layer.catch((error) =>
      SecretsEntryError.make({
        message:
          Predicate.hasProperty(error, 'message') &&
          Predicate.isString(error.message)
            ? error.message
            : String(error),
      }).pipe(Effect.fail, Layer.effectDiscard),
    ),
  );

/**
 * A configuration that answers only `ALCHEMY_PROFILE`, with the chosen
 * profile. Every entry builds over it, so its credentials resolve against
 * that profile and nothing a provider loads can redirect them.
 */
export const pinnedBaseProvider = (
  profile: string | undefined,
): ConfigProvider.ConfigProvider => {
  const pinned = ConfigProvider.fromEnv({
    env: profile === undefined ? {} : { ALCHEMY_PROFILE: profile },
  });

  return ConfigProvider.make((path) =>
    path[0] === 'ALCHEMY_PROFILE' ? pinned.load(path) : Effect.undefined,
  );
};

/** The stage, a stack spec without resources, and an empty auth registry. */
export const stackServices = (stackName: string, stage: string) =>
  Context.make(Alchemy.Stage, stage).pipe(
    Context.add(Alchemy.Stack, {
      name: stackName,
      stage,
      resources: {},
      bindings: {},
      actions: {},
    }),
    Context.add(Alchemy.AuthProviders, {}),
  );

/**
 * What a `secrets` entry builds against: the stack services and a
 * configuration that holds only the pinned profile. A secrets store uses the
 * same, so it logs in as loading does.
 */
export const secretsServices = (
  stackName: string,
  stage: string,
  profile: string | undefined,
) =>
  Layer.mergeAll(
    Layer.succeedContext(stackServices(stackName, stage)),
    ConfigProvider.layer(pinnedBaseProvider(profile)),
  );

/** Fails unless the stage matches Alchemy's pattern. `source` names where it came from. */
export const validateStage = (stage: string, source: string) =>
  STAGE_NAME_PATTERN.test(stage)
    ? Effect.succeed(stage)
    : Effect.fail(
        InvalidStageError.make({
          message: `Invalid ${source} '${stage}'. Must match [a-z0-9]+([-_a-z0-9]+)*.`,
        }),
      );

/**
 * Import the stack entrypoint once, keeping the module `importStack`
 * imported, so its other exports come from the same evaluation as the stack.
 */
export const importEntrypoint = Effect.fn('stackSecrets.importEntrypoint')(
  function* (entrypoint: string) {
    const loader = yield* StackModuleLoader;
    let module: Awaited<ReturnType<StackModuleLoader['import']>> = {};

    const stack = yield* Alchemist.importStack(entrypoint).pipe(
      Effect.provideService(StackModuleLoader, {
        import: (url) =>
          loader.import(url).then((imported) => {
            module = imported;

            return imported;
          }),
      }),
    );

    const exported = Predicate.hasProperty(module, 'secretDefinitions')
      ? module.secretDefinitions
      : undefined;

    const profile = Predicate.hasProperty(module, 'alchemyProfile')
      ? module.alchemyProfile
      : undefined;

    return {
      stack,
      stackName: stack.stackName,
      /** The entrypoint's `secretDefinitions` export, when it has one. */
      definitions: isCollection(exported) ? exported : undefined,
      /** The entrypoint's `alchemyProfile` export, when it is a non-empty string. */
      alchemyProfile: Schema.is(Schema.NonEmptyString)(profile)
        ? profile
        : undefined,
    };
  },
);

export type ImportedEntrypoint = Effect.Success<
  ReturnType<typeof importEntrypoint>
>;

/**
 * The stack's `secrets` list for a stage, its callbacks evaluated as a
 * deploy of that stage would. `undefined` when the stack declares none.
 */
export const resolveEntries = Effect.fn('stackSecrets.resolveEntries')(
  function* (imported: ImportedEntrypoint, stage: string) {
    if (imported.stack.secrets === undefined) return undefined;

    const declared = yield* resolveSecretsOption(imported.stack.secrets).pipe(
      Effect.provideContext(stackServices(imported.stackName, stage)),
    );

    const entries: ReadonlyArray<SecretsEntry> = Arr.ensure(declared);

    return entries;
  },
);
