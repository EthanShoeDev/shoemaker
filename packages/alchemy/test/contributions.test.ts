import { assert, describe, it } from '@effect/vitest';
import * as Alchemist from 'alchemy/Alchemist';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import * as Schema from 'effect/Schema';

import tsdownConfig from '../tsdown.config.ts';

const Manifest = Schema.fromJsonString(
  Schema.Struct({
    exports: Schema.Record(Schema.String, Schema.Unknown),
    publishConfig: Schema.Struct({
      exports: Schema.Record(Schema.String, Schema.Unknown),
    }),
    alchemy: Schema.Struct({ contributes: Schema.Array(Schema.String) }),
  }),
);

const BuildConfig = Schema.Struct({
  entry: Schema.Record(Schema.String, Schema.String),
});

describe('alchemy.contributes', () => {
  // `alchemy profile edit --add <Provider>` knows a login only when the
  // package's `alchemy.contributes` names the module that contributes it.
  it.effect(
    'registers every module with a login, in source and published',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const root = path.resolve(import.meta.dirname, '..');

        const build =
          yield* Schema.decodeUnknownEffect(BuildConfig)(tsdownConfig);

        const manifest = yield* fs
          .readFileString(path.join(root, 'package.json'))
          .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Manifest)));

        const names = yield* fs.readDirectory(root);

        // A file at the top (README.md) fails `exists` with ENOTDIR.
        const modules = yield* Effect.filter(names, (name) =>
          fs
            .exists(path.join(root, name, 'src/auth-provider.ts'))
            .pipe(Effect.orElseSucceed(() => false)),
        );

        assert.includeMembers(modules, ['gitea', 'grafana']);

        for (const dir of modules) {
          const subpath = `./${dir}/Contributions`;
          const source = `${dir}/src/contributions.ts`;
          assert.include(
            manifest.alchemy.contributes,
            `shoemaker-alchemy/${dir}/Contributions`,
          );
          assert.strictEqual(manifest.exports[subpath], `./${source}`);
          assert.deepStrictEqual(manifest.publishConfig.exports[subpath], {
            types: `./dist/${dir}-contributions.d.mts`,
            default: `./dist/${dir}-contributions.mjs`,
          });
          assert.strictEqual(build.entry[`${dir}-contributions`], source);
        }
      }).pipe(Effect.provide(Alchemist.layer()), Effect.scoped),
  );
});
