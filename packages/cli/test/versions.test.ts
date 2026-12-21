import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array,
  Effect,
  FileSystem,
  Option,
  Path,
  Record,
  Schema,
  String,
} from 'effect';

import { admits } from '../src/checks/workspace.ts';
import {
  CATALOG_FOLLOWS,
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

const RootManifest = Schema.fromJsonString(
  Schema.Struct({
    workspaces: Schema.Struct({
      catalog: Schema.Record(Schema.String, Schema.String),
    }),
  }),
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

  const rootManifest = yield* Effect.flatMap(
    fs.readFileString(path.join(root, 'package.json')),
    Schema.decodeEffect(RootManifest),
  );

  return { config, manifests, catalog: rootManifest.workspaces.catalog };
}).pipe(Effect.provide(BunServices.layer));

// Releases bump the fixed group's package.json versions and nothing else, so
// the range generated repos get must follow them.
describe('shoemaker family versions', () => {
  it.effect('match the changesets fixed group', () =>
    Effect.gen(function* () {
      const { config } = yield* readRepo;

      const group = Option.getOrThrow(
        Array.findFirst(config.fixed, Array.contains('shoemaker')),
      );

      assert.sameMembers([...group], [...shoemakerFamily]);
    }),
  );

  it.effect('admit every package version in the group', () =>
    Effect.gen(function* () {
      const { manifests } = yield* readRepo;

      for (const name of shoemakerFamily) {
        const { version } = Option.getOrThrow(
          Array.findFirst(manifests, (pkg) => pkg.name === name),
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
  const pinnedAlchemy = Array.filter(
    Array.filter(Record.keys(versions), isDependency),
    isAlchemyPackage,
  );

  it('are npm releases, one version per family', () => {
    assert.include(pinnedAlchemy, '@alchemy.run/infisical');

    for (const kind of ['alchemy', 'distilled']) {
      const pins = Array.map(
        Array.filter(
          pinnedAlchemy,
          (name) =>
            String.startsWith('@distilled.cloud/')(name) ===
            (kind === 'distilled'),
        ),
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

describe('pins the root catalog follows', () => {
  it.effect('hold the same version in the catalog', () =>
    Effect.gen(function* () {
      const { catalog } = yield* readRepo;
      assert.include(CATALOG_FOLLOWS, 'shiki');
      assert.include(CATALOG_FOLLOWS, 'beautiful-mermaid');

      for (const name of CATALOG_FOLLOWS) {
        assert.strictEqual(catalog[name], versions[name], name);
      }
    }),
  );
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
