import {
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Schema,
  String,
} from 'effect';

import { sha256 } from '../engine/hash.ts';
import { ShoemakerConfig } from './schema.ts';

export const CONFIG_PATH = 'shoemaker.config.ts';

export class ConfigError extends Schema.TaggedError<
  ConfigError,
  { readonly brand: unique symbol }
>()('shoemaker/config/load/ConfigError', { message: Schema.String }) {}

const RetiredSecretsValue = Schema.Literals(['varlock', 'secretspec']);

export class RetiredSecretsManager extends Schema.TaggedError<
  RetiredSecretsManager,
  { readonly brand: unique symbol }
>()('shoemaker/config/load/RetiredSecretsManager', {
  value: RetiredSecretsValue,
  message: Schema.String,
}) {}

// A config that still names a removed secrets manager.
const RetiredConfig = Schema.Struct({ secrets: RetiredSecretsValue });

const DEFINE_IMPORT =
  /import\s*\{\s*defineConfig\s*\}\s*from\s*['"]shoemaker\/config['"];?/u;

const importDefault = Effect.fnUntraced(function* (
  file: string,
  source: string,
) {
  const path = yield* Path.Path;
  // The query string defeats the module cache after `add` rewrites the file;
  // keyed by content, as two loads can land in the same millisecond.
  const fileUrl = yield* path.toFileUrl(file);
  const url = `${fileUrl.href}?v=${String.slice(0, 16)(sha256(source))}`;

  return yield* Effect.tryPromise({
    // dynamic-import -- shoemaker.config.ts is user code located at runtime
    try: (): Promise<{ readonly default?: unknown }> => import(url),
    catch: (error) =>
      ConfigError.make({
        message: `Could not load ${file}: ${Predicate.isError(error) ? error.message : globalThis.String(error)}`,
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
    String.replace(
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
    Effect.catchTag('shoemaker/config/load/ConfigError', (error) =>
      DEFINE_IMPORT.test(source)
        ? importStandalone(source)
        : Effect.fail(error),
    ),
  );

  const retired = Option.map(
    Schema.decodeUnknownOption(RetiredConfig)(loaded),
    (config) => config.secrets,
  );

  if (Option.isSome(retired)) {
    return yield* RetiredSecretsManager.make({
      value: retired.value,
      message: `Invalid ${file}: \`secrets: '${retired.value}'\` has been removed. Set \`secrets\` to 'infisical' | 'none' and follow the migration steps in the shoemaker changelog (remove ${retired.value} files/deps, switch \`varlock/env\` reads to Effect \`Config\` or \`process.env\`, then run \`shoemaker sync\` and \`shoemaker doctor\`).`,
    });
  }

  return yield* Schema.decodeUnknownEffect(ShoemakerConfig)(loaded).pipe(
    Effect.mapError((error) =>
      ConfigError.make({ message: `Invalid ${file}:\n${error.message}` }),
    ),
  );
});
