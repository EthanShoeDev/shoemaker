import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  Schema,
  String as Str,
} from 'effect';

import { admits } from '../src/checks/workspace.ts';
import {
  effectFamily,
  isAlchemyPackage,
  isDependency,
  NPM_SPEC,
  shoemakerFamily,
  versionOf,
  versions,
} from '../src/versions.ts';

const ChangesetConfig = Schema.fromJsonString(
  Schema.Struct({ fixed: Schema.String.pipe(Schema.Array, Schema.Array) }),
);
const Manifest = Schema.fromJsonString(
  Schema.Struct({ name: Schema.String, version: Schema.String }),
);

const readRepo = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.resolve(import.meta.dirname, '../../..');
  const configText = yield* fs.readFileString(
    path.join(root, '.changeset/config.json'),
  );
  const config = yield* Schema.decodeEffect(ChangesetConfig)(configText);
  const dirs = yield* fs.readDirectory(path.join(root, 'packages'));
  const manifests = yield* Effect.forEach(
    dirs,
    (dir) =>
      Effect.flatMap(
        fs.readFileString(path.join(root, 'packages', dir, 'package.json')),
        Schema.decodeEffect(Manifest),
      ),
    { concurrency: 1 },
  );
  return { config, manifests };
}).pipe(Effect.provide(BunServices.layer));

// Releases bump the fixed group's package.json versions and nothing else, so
// the range generated repos get must follow them.
describe('shoemaker family versions', () => {
  it.effect('match the changesets fixed group', () =>
    Effect.gen(function* () {
      const { config } = yield* readRepo;
      const group = Option.getOrThrow(
        Arr.findFirst(config.fixed, Arr.contains('shoemaker')),
      );
      assert.sameMembers([...group], [...shoemakerFamily]);
    }),
  );

  it.effect('admit every package version in the group', () =>
    Effect.gen(function* () {
      const { manifests } = yield* readRepo;
      for (const name of shoemakerFamily) {
        const { version } = Option.getOrThrow(
          Arr.findFirst(manifests, (pkg) => pkg.name === name),
        );
        assert.isTrue(
          admits(versions[name], version),
          `${name}@${version} is outside ${versions[name]}`,
        );
      }
    }),
  );
});

describe('Alchemy versions', () => {
  const pinnedAlchemy = Arr.filter(
    Arr.filter(Rec.keys(versions), isDependency),
    isAlchemyPackage,
  );

  it('are npm releases, one version per family', () => {
    assert.include(pinnedAlchemy, '@alchemy.run/infisical');
    const family = (name: string) =>
      Str.startsWith('@distilled.cloud/')(name) ? 'distilled' : 'alchemy';
    for (const kind of ['alchemy', 'distilled']) {
      const pins = Arr.map(
        Arr.filter(pinnedAlchemy, (name) => family(name) === kind),
        (name) => versions[name],
      );
      assert.strictEqual(new Set(pins).size, 1, kind);
      for (const pin of pins) assert.isTrue(NPM_SPEC.test(pin), pin);
    }
  });

  it('hold a package the repo added to its family', () => {
    assert.strictEqual(versionOf('@alchemy.run/sql'), versions.alchemy);
    assert.strictEqual(
      versionOf('@distilled.cloud/cloudflare'),
      versions['@distilled.cloud/infisical'],
    );
  });
});

describe('Effect UI versions', () => {
  it('release with effect', () => {
    for (const name of ['@effect/ui-devtools', '@effect/ui-native'] as const) {
      assert.strictEqual(versions[name], versions.effect, name);
      assert.include(effectFamily, name);
    }
    assert.notProperty(versions, '@effect/ui');
    assert.notProperty(versions, '@effect/ui-kit');
  });
});
