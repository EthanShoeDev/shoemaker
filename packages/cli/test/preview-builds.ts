import { ManifestJson } from '@alchemy.run/pkg/Manifest';
import { tarballUrl } from '@alchemy.run/pkg/Protocol';
import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array,
  Effect,
  FileSystem,
  Path,
  Predicate,
  Record,
  Schema,
  String,
} from 'effect';
import { Digest } from 'effect/crypto';

import {
  readJsonObject,
  stringRecord,
  writeJson,
} from '../../../scripts/lib/json.ts';
import { packLocal } from '../../../scripts/lib/pack-local.ts';
import {
  PREVIEW_REGISTRY,
  previewManifest,
  rawTarballs,
  repackAll,
} from '../../../scripts/lib/pack-preview.ts';
import {
  publishablePackages,
  repoRoot,
} from '../../../scripts/lib/packages.ts';
import { run } from '../../../scripts/lib/run.ts';
import { isJsonArray, isJsonRecord } from '../src/engine/json.ts';

// Preview builds (scripts/pack-preview.ts), checked from the tarballs
// e2e.test.ts packs: a second test file packing at the same time would race
// on each package's prepack swap of package.json. `packs` is the map
// packLocal returned (in `overridesFile`); `out` holds what the checks write.

const SECTIONS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

const INSTALLED = [
  'dependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

/**
 * Published entries that run from source on purpose. shoemaker-board's
 * `/alchemy` runs under Bun from its TypeScript (its types come from dist),
 * so the Worker it deploys names its own file as `main`.
 */
const FROM_SOURCE: Readonly<Record<string, ReadonlyArray<string>>> = {
  'shoemaker-board': ['./src/alchemy.ts', './src/client.ts'],
};

const PackageJson = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Json),
);

const freshDir = Effect.fnUntraced(function* (out: string, name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = path.join(out, name);
  yield* fs.remove(dir, { recursive: true, force: true });
  yield* fs.makeDirectory(dir, { recursive: true });

  return dir;
});

const hashes = (packages: ReadonlyArray<{ name: string; sha256: string }>) =>
  Record.fromEntries(
    Array.map(packages, (pkg) => [pkg.name, pkg.sha256] as const),
  );

// Every string inside a package.json value (exports maps nest).
const strings = (value: Schema.Json | undefined): ReadonlyArray<string> => {
  if (Predicate.isString(value)) return [value];

  if (isJsonArray(value)) return Array.flatMap(value, strings);

  if (isJsonRecord(value)) return Array.flatMap(Record.values(value), strings);

  return [];
};

const publishableNames = Effect.map(publishablePackages, (packages) =>
  Array.sort(
    Array.map(packages, (pkg) => pkg.name),
    String.Order,
  ),
);

// Spec "A preview installs like the release": built entry points, no
// workspace: or catalog: specs, and links between packages of one
// publication.
const previewBuildsMatchTheRelease = Effect.fnUntraced(function* (
  packs: Record<string, string>,
  out: string,
) {
  const path = yield* Path.Path;
  const dir = yield* freshDir(out, 'preview');
  const raws = yield* rawTarballs(packs);
  const packages = yield* repackAll(raws, PREVIEW_REGISTRY, dir);
  const head = String.repeat(40)('a');
  const manifest = yield* previewManifest(packages, PREVIEW_REGISTRY, head);
  const decoded = yield* Schema.decodeEffect(ManifestJson)(manifest.text);
  const expected = yield* publishableNames;
  assert.deepStrictEqual(
    Array.map(decoded.packages, (pkg) => pkg.name),
    expected,
  );

  const urls = Record.map(hashes(packages), (sha256, name) =>
    tarballUrl(PREVIEW_REGISTRY, name, sha256),
  );

  let linked = 0;

  for (const pkg of packages) {
    const text = yield* run('tar', [
      '-xzOf',
      path.join(dir, pkg.file),
      'package/package.json',
    ]);

    const json = yield* Schema.decodeEffect(PackageJson)(text);

    for (const section of SECTIONS) {
      const specs = stringRecord(json[section]);

      for (const spec of Record.values(specs)) {
        assert.notMatch(spec, /^(workspace|catalog):/u, pkg.name);
      }

      if (!Array.contains(INSTALLED, section)) continue;

      for (const [name, spec] of Record.toEntries(specs)) {
        const url = urls[name];

        if (url === undefined) continue;
        assert.strictEqual(spec, url, `${pkg.name} ${section}.${name}`);
        linked += 1;
      }
    }

    const entries = Array.flatMap(
      [json.exports, json.bin, json.main, json.types],
      strings,
    );

    for (const entry of entries) {
      if (Array.contains(FROM_SOURCE[pkg.name] ?? [], entry)) continue;
      assert.notInclude(entry, './src', pkg.name);
    }
  }

  // shoemaker -> oxfmt-config, oxlint-config -> oxlint-plugins, and
  // edgehog's peer on admin, at least.
  assert.isAtLeast(linked, 3);
});

// A copy of `raw` with one more file, as if its package had changed.
const changedTarball = Effect.fnUntraced(function* (raw: string, dir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const unpacked = path.join(dir, 'unpacked');
  yield* fs.makeDirectory(unpacked, { recursive: true });
  yield* run('tar', ['-xzf', raw, '-C', unpacked]);
  yield* fs.writeFileString(path.join(unpacked, 'package', 'CHANGED'), 'x');
  const file = path.join(dir, path.basename(raw));
  yield* run('tar', ['-czf', file, '-C', unpacked, 'package']);

  return file;
});

// Spec "A pinned build stays the same" and "Unchanged package": the same
// tree gives the same bytes, and a change moves only its package and the
// packages that install it.
const previewBuildsAreReproducible = Effect.fnUntraced(function* (
  packs: Record<string, string>,
  out: string,
) {
  const path = yield* Path.Path;
  const raws = yield* rawTarballs(packs);
  const firstDir = yield* freshDir(out, 'preview-first');
  const first = yield* repackAll(raws, PREVIEW_REGISTRY, firstDir);
  // A second pack of the same tree, whatever else `bun pm pack` varies.
  const againDir = yield* freshDir(out, 'preview-packs-again');
  const repacked = yield* packLocal(againDir);
  const again = yield* rawTarballs(repacked);
  const secondDir = yield* freshDir(out, 'preview-second');
  const second = yield* repackAll(again, PREVIEW_REGISTRY, secondDir);
  assert.deepStrictEqual(hashes(second), hashes(first));

  const scratch = yield* freshDir(out, 'preview-changed');

  const changed = yield* Effect.forEach(
    raws,
    (raw) =>
      raw.dir === path.join('packages', 'oxfmt-config')
        ? Effect.map(changedTarball(raw.file, scratch), (file) => ({
            ...raw,
            file,
          }))
        : Effect.succeed(raw),
    { concurrency: 1 },
  );

  const thirdDir = yield* freshDir(out, 'preview-third');
  const third = yield* repackAll(changed, PREVIEW_REGISTRY, thirdDir);
  const before = hashes(first);
  const moved = Array.filter(third, (pkg) => before[pkg.name] !== pkg.sha256);
  assert.deepStrictEqual(
    Array.map(moved, (pkg) => pkg.name),
    ['shoemaker', 'shoemaker-oxfmt-config'],
  );
});

const CONSUMER = Array.join(
  [
    "import { defineAccess } from 'shoemaker-admin/access';",
    '',
    'export const access: typeof defineAccess = defineAccess;',
    '',
  ],
  '\n',
);

// Spec "Install outside the repo" and "Two packages from one commit", with
// file URLs standing in for the registry in its own layout,
// `<name>/-/<sha256>.tgz`.
const previewInstallsOutsideTheRepo = Effect.fnUntraced(function* (
  packs: Record<string, string>,
  out: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const registryDir = yield* freshDir(out, 'preview-registry');
  const registry = `file:${registryDir}`;
  const flat = yield* freshDir(out, 'preview-flat');
  const raws = yield* rawTarballs(packs);
  const packages = yield* repackAll(raws, registry, flat);

  const urls = Record.map(hashes(packages), (sha256, name) =>
    tarballUrl(registry, name, sha256),
  );

  for (const pkg of packages) {
    const url = tarballUrl(registry, pkg.name, pkg.sha256);
    const target = String.replace(/^file:/u, '')(url);
    yield* fs.makeDirectory(path.dirname(target), { recursive: true });
    yield* fs.copyFile(path.join(flat, pkg.file), target);
  }

  const rootManifest = yield* readJsonObject(path.join(root, 'package.json'));

  const { workspaces } = rootManifest;

  const catalog = isJsonRecord(workspaces)
    ? stringRecord(workspaces.catalog)
    : {};

  // A missing entry fails here, as the manifest's encode would.
  const shoemakerUrl = yield* Effect.fromOption(Record.get(urls, 'shoemaker'));

  const adminUrl = yield* Effect.fromOption(
    Record.get(urls, 'shoemaker-admin'),
  );

  const typescript = yield* Effect.fromOption(
    Record.get(catalog, 'typescript'),
  );

  const consumer = yield* freshDir(out, 'preview-consumer');
  yield* writeJson(path.join(consumer, 'package.json'), {
    name: 'preview-consumer',
    private: true,
    type: 'module',
    dependencies: {
      shoemaker: shoemakerUrl,
      'shoemaker-admin': adminUrl,
    },
    devDependencies: { typescript },
  });
  yield* writeJson(path.join(consumer, 'tsconfig.json'), {
    compilerOptions: {
      strict: true,
      module: 'preserve',
      moduleResolution: 'bundler',
      target: 'esnext',
      noEmit: true,
      skipLibCheck: true,
      types: [],
    },
    include: ['index.ts'],
  });
  yield* fs.writeFileString(path.join(consumer, 'index.ts'), CONSUMER);
  yield* run('bun', ['install'], { cwd: consumer });
  yield* run('bunx', ['tsc', '--noEmit', '-p', '.'], { cwd: consumer });
  // shoemaker's own shoemaker-oxfmt-config came from the same publication.
  const lock = yield* fs.readFileString(path.join(consumer, 'bun.lock'));
  assert.include(lock, urls['shoemaker-oxfmt-config'] ?? 'missing');
});

const PACK_TIMEOUT = 300_000;

// Registers the checks, for e2e.test.ts to call once its packs exist.
export const previewBuildTests = (
  layout: Effect.Effect<
    { readonly out: string; readonly overridesFile: string },
    never,
    Path.Path
  >,
) => {
  const withPacks = <A, E, R>(
    check: (
      packs: Record<string, string>,
      out: string,
    ) => Effect.Effect<A, E, R>,
  ) =>
    Effect.gen(function* () {
      const { out, overridesFile } = yield* layout;
      const packed = yield* readJsonObject(overridesFile);

      return yield* check(stringRecord(packed), out);
    }).pipe(Effect.provide([BunServices.layer, Digest.layerWebCrypto]));

  describe('preview builds', () => {
    it.live(
      'install like the release',
      () => withPacks(previewBuildsMatchTheRelease),
      PACK_TIMEOUT,
    );
    it.live(
      'repack reproducibly, moving only a changed package and its dependents',
      () => withPacks(previewBuildsAreReproducible),
      PACK_TIMEOUT,
    );
    it.live(
      'install outside the repo from the registry layout',
      () => withPacks(previewInstallsOutsideTheRepo),
      PACK_TIMEOUT,
    );
  });
};
