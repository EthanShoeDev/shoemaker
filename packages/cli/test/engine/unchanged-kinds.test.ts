import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array as Arr,
  Effect,
  FileSystem,
  Path,
  Record as Rec,
  Schema,
} from 'effect';

import { defaultConfig } from '../../src/config/schema.ts';
import { formatFiles } from '../../src/engine/format.ts';
import { generate } from '../../src/engine/generate.ts';
import { renderJson } from '../../src/engine/json.ts';
import { GeneratedFile } from '../../src/engine/types.ts';
import { expoOnly, fixtureScope, foldkitOnly } from '../fixtures/configs.ts';

// What sync writes for these files, as fixtures/unchanged.json records it
// (a json-merge fragment as its JSON).
const rendered = Effect.fnUntraced(function* (
  config: Parameters<typeof generate>[0],
  scope: (path: string) => boolean,
) {
  const files = yield* formatFiles(
    Arr.filter(generate(config).files, (f) => scope(f.path)),
  );
  const entries = yield* Effect.forEach(
    files,
    Effect.fnUntraced(function* (file) {
      const content = GeneratedFile.$is('Merge')(file)
        ? yield* renderJson(file.json)
        : file.content;
      return [file.path, { strategy: file.strategy, content }] as const;
    }),
    { concurrency: 1 },
  );
  return Rec.fromEntries(entries);
});

const Fixture = Schema.fromJsonString(
  Schema.Record(
    Schema.String,
    Schema.Record(
      Schema.String,
      Schema.Struct({ strategy: Schema.String, content: Schema.String }),
    ),
  ),
);

const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs.readFileString(
    path.join(import.meta.dirname, '../fixtures/unchanged.json'),
  );
  return yield* Schema.decodeEffect(Fixture)(text);
}).pipe(Effect.provide(BunServices.layer));

describe('the Effect UI kinds leave other kinds alone', () => {
  it.effect('a Foldkit-only repo syncs byte for byte as before', () =>
    Effect.gen(function* () {
      const before = yield* fixture;
      const now = yield* rendered(
        foldkitOnly(defaultConfig),
        fixtureScope.foldkit,
      );
      assert.deepStrictEqual(now, before.foldkit);
    }),
  );

  it.effect('an Expo-only repo syncs byte for byte as before', () =>
    Effect.gen(function* () {
      const before = yield* fixture;
      const now = yield* rendered(expoOnly(defaultConfig), fixtureScope.expo);
      assert.deepStrictEqual(now, before.expo);
    }),
  );
});
