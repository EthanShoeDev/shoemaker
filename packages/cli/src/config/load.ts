import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Schema,
  String as Str,
} from 'effect';

import { sha256 } from '../engine/hash.ts';
import { decodeConfig } from './schema.ts';

export const CONFIG_PATH = 'shoemaker.config.ts';

export class ConfigError extends Schema.TaggedError<
  ConfigError,
  { readonly brand: unique symbol }
>()('ConfigError', { message: Schema.String }) {}

const RetiredSecretsValue = Schema.Literals(['varlock', 'secretspec']);
const isRetiredSecretsValue = Schema.is(RetiredSecretsValue);

export class RetiredSecretsManager extends Schema.TaggedError<
  RetiredSecretsManager,
  { readonly brand: unique symbol }
>()('RetiredSecretsManager', {
  value: RetiredSecretsValue,
  message: Schema.String,
}) {}

const retiredSecretsValue = (loaded: unknown) => {
  if (!Predicate.isObject(loaded) || !('secrets' in loaded)) return undefined;
  return isRetiredSecretsValue(loaded.secrets) ? loaded.secrets : undefined;
};

export class RetiredAppKind extends Schema.TaggedError<
  RetiredAppKind,
  { readonly brand: unique symbol }
>()('RetiredAppKind', { app: Schema.String, message: Schema.String }) {}

const AppKinds = Schema.Struct({
  apps: Schema.Array(
    Schema.Struct({ name: Schema.String, kind: Schema.String }),
  ),
});
const appKindsOf = Schema.decodeUnknownOption(AppKinds);

// The first app still on a kind shoemaker no longer generates.
const foldkitAppOf = (loaded: unknown) =>
  appKindsOf(loaded).pipe(
    Option.flatMap(({ apps }) =>
      Arr.findFirst(apps, (app) => app.kind === 'foldkit'),
    ),
    Option.map((app) => app.name),
    Option.getOrUndefined,
  );

const DEFINE_IMPORT =
  /import\s*\{\s*defineConfig\s*\}\s*from\s*['"]shoemaker\/config['"];?/u;

const describe = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const importDefault = Effect.fnUntraced(function* (
  file: string,
  source: string,
) {
  const path = yield* Path.Path;
  // The query string defeats the module cache after `add` rewrites the file;
  // keyed by content, as two loads can land in the same millisecond.
  const fileUrl = yield* path.toFileUrl(file);
  const url = `${fileUrl.href}?v=${Str.slice(0, 16)(sha256(source))}`;
  return yield* Effect.tryPromise({
    // dynamic-import -- shoemaker.config.ts is user code located at runtime
    try: (): Promise<{ readonly default?: unknown }> => import(url),
    catch: (error) =>
      ConfigError.make({
        message: `Could not load ${file}: ${describe(error)}`,
      }),
  }).pipe(Effect.map((module) => module.default));
});

// Before `bun install` the repo cannot resolve `shoemaker/config`.
// `defineConfig` is the identity, so load a copy with the import inlined.
const importStandalone = Effect.fnUntraced(function* (source: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* fs.makeTempDirectoryScoped({
    prefix: 'shoemaker-config-',
  });
  const file = path.join(dir, CONFIG_PATH);
  yield* fs.writeFileString(
    file,
    Str.replace(
      DEFINE_IMPORT,
      'const defineConfig = <T,>(config: T): T => config;',
    )(source),
  );
  return yield* importDefault(file, source);
}, Effect.scoped);

export const configExists = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fs.exists(path.join(root, CONFIG_PATH));
});

export const loadConfig = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.resolve(root, CONFIG_PATH);
  const exists = yield* fs.exists(file);
  if (!exists) {
    return yield* ConfigError.make({
      message: `No ${CONFIG_PATH} in ${path.resolve(root)}. Run \`shoemaker init\` or \`shoemaker adopt\` first.`,
    });
  }
  const source = yield* fs.readFileString(file);
  const loaded = yield* importDefault(file, source).pipe(
    Effect.catchTag('ConfigError', (error) =>
      DEFINE_IMPORT.test(source)
        ? importStandalone(source)
        : Effect.fail(error),
    ),
  );
  const retired = retiredSecretsValue(loaded);
  if (retired !== undefined) {
    return yield* RetiredSecretsManager.make({
      value: retired,
      message: `Invalid ${file}: \`secrets: '${retired}'\` has been removed. Set \`secrets\` to 'infisical' | 'none' and follow the migration steps in the shoemaker changelog (remove ${retired} files/deps, switch \`varlock/env\` reads to Effect \`Config\` or \`process.env\`, then run \`shoemaker sync\` and \`shoemaker doctor\`).`,
    });
  }
  const foldkitApp = foldkitAppOf(loaded);
  if (foldkitApp !== undefined) {
    return yield* RetiredAppKind.make({
      app: foldkitApp,
      message: `Invalid ${file}: apps.${foldkitApp}.kind \`'foldkit'\` has been removed. Port the app to Effect UI, set its kind to 'effect-ui' and follow the migration steps in the shoemaker changelog, then run \`shoemaker sync\` and \`shoemaker doctor\`.`,
    });
  }
  return yield* decodeConfig(loaded).pipe(
    Effect.mapError((error) =>
      ConfigError.make({ message: `Invalid ${file}:\n${error.message}` }),
    ),
  );
});
