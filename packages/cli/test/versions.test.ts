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
  alchemyCommit,
  isDependency,
  NPM_SPEC,
  shoemakerFamily,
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
  const alchemyPackages = Arr.filter(
    Arr.filter(Rec.keys(versions), isDependency),
    (name) => name === 'alchemy' || Str.startsWith('@alchemy.run/')(name),
  );

  it('are preview builds of one main commit', () => {
    assert.include(alchemyPackages, '@alchemy.run/infisical');
    const commits = Arr.map(alchemyPackages, (name) => {
      const match =
        /^https:\/\/pkg\.alchemy\.run\/(?<pkg>.+)\/(?<sha>[0-9a-f]{7,40})$/u.exec(
          versions[name],
        );
      assert.strictEqual(match?.groups?.pkg, name);
      return match?.groups?.sha;
    });
    assert.deepStrictEqual([...new Set(commits)], [alchemyCommit]);
  });
});

const effectUiPackages = [
  '@effect/ui',
  '@effect/ui-devtools',
  '@effect/ui-kit',
  '@effect/ui-native',
] as const;

describe('Effect UI versions', () => {
  it('are snapshots of one commit', () => {
    const commits = Arr.map(effectUiPackages, (name) => {
      const match =
        /^https:\/\/pkg\.pr\.new\/Effect-TS\/ui\/(?<pkg>[^@]+|@[^@]+)@(?<sha>[0-9a-f]{7,40})$/u.exec(
          versions[name],
        );
      assert.strictEqual(match?.groups?.pkg, name);
      return match?.groups?.sha;
    });
    assert.strictEqual(new Set(commits).size, 1);
  });

  // update-versions moves (and looks up) only plain npm versions.
  it('are left alone by update-versions', () => {
    for (const name of effectUiPackages) {
      assert.isFalse(NPM_SPEC.test(versions[name]), name);
    }
  });
});
