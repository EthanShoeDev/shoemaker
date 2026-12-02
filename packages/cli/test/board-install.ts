import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array as Arr,
  Effect,
  FileSystem,
  Path,
  Predicate,
  Record as Rec,
  String as Str,
} from 'effect';

import {
  readJsonObject,
  stringRecord,
  writeJson,
} from '../../../scripts/lib/json.ts';
import { repoRoot } from '../../../scripts/lib/packages.ts';
import { run } from '../../../scripts/lib/run.ts';

// shoemaker-board's packed tarball, installed into a project that has no UI
// framework or bundler, as a host installs it. Checked from the tarballs
// e2e.test.ts packs: a second test file packing at the same time would race
// on the package's prepack swap of package.json. Nothing is deployed.

const BOARD = 'shoemaker-board';

/** The board's peers, from the root catalog: the builds it is tested with. */
const PEERS = [
  'alchemy',
  '@alchemy.run/cloudflare',
  '@alchemy.run/domain',
  'effect',
] as const;

/** What a host needs from the tarball, besides its compiled entry points. */
const SHIPPED = [
  'package/dist/web/index.html',
  'package/dist/alchemy.d.mts',
  'package/dist/client.d.mts',
  'package/src/alchemy.ts',
  'package/src/client.ts',
  'package/server/src/BoardWorker.ts',
  'package/web/src/worker.ts',
  'package/skills/board/SKILL.md',
];

/**
 * The README's files: each ```ts block whose first line is `// <path>`, by
 * that path. A host copies them as they are, so they must typecheck together.
 */
const readmeFiles = Effect.fnUntraced(function* (readme: string) {
  const blocks = Arr.map(
    Array.from(Str.matchAll(/```ts\n\/\/ (\S+\.ts)\n[\s\S]*?```/gu)(readme)),
    (match) => [match[1] ?? '', Str.slice(6, -3)(match[0])] as const,
  );
  const paths = Arr.map(blocks, ([file]) => file);
  if (Arr.dedupe(paths).length !== paths.length) {
    return yield* Effect.die(
      `README.md names a file twice: ${Arr.join(paths, ', ')}`,
    );
  }
  if (!Arr.contains(paths, 'alchemy.run.ts')) {
    return yield* Effect.die('README.md has no alchemy.run.ts example');
  }
  return blocks;
});

/** The root catalog: `workspaces.catalog` in package.json. */
const catalogOf = Effect.fnUntraced(function* (manifestPath: string) {
  const manifest = yield* readJsonObject(manifestPath);
  const { workspaces } = manifest;
  return stringRecord(
    Predicate.hasProperty(workspaces, 'catalog') ? workspaces.catalog : {},
  );
});

export const boardInstallTests = (
  layout: Effect.Effect<
    { readonly out: string; readonly overridesFile: string },
    never,
    Path.Path
  >,
) =>
  describe('shoemaker-board in a host', () => {
    it.effect(
      'installs without Foldkit or Vite, and its README files typecheck',
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const root = yield* repoRoot;
          const { out, overridesFile } = yield* layout;
          const packed = yield* readJsonObject(overridesFile);
          const packs = stringRecord(packed);
          const tarball = packs[BOARD];
          assert.isDefined(tarball);

          const listed = yield* run('tar', [
            '-tzf',
            Str.replace('file:', '')(tarball),
          ]);
          const files = Str.split(listed, '\n');
          for (const file of SHIPPED) assert.include(files, file);

          const rootCatalog = yield* catalogOf(path.join(root, 'package.json'));
          const pinned = Rec.fromEntries(
            Arr.map(PEERS, (name) => [name, rootCatalog[name] ?? ''] as const),
          );
          const dir = path.join(out, 'board-host');
          yield* fs.remove(dir, { recursive: true, force: true });
          yield* fs.makeDirectory(dir, { recursive: true });
          yield* writeJson(path.join(dir, 'package.json'), {
            name: 'board-host',
            private: true,
            type: 'module',
            dependencies: { ...pinned, [BOARD]: tarball },
            devDependencies: {
              'bun-types': rootCatalog['bun-types'] ?? '',
              typescript: rootCatalog.typescript ?? '',
            },
            // As the README says: every Alchemy package from one build.
            overrides: { ...pinned, [BOARD]: tarball },
          });
          yield* writeJson(path.join(dir, 'tsconfig.json'), {
            compilerOptions: {
              strict: true,
              exactOptionalPropertyTypes: true,
              noUncheckedIndexedAccess: true,
              module: 'ESNext',
              moduleResolution: 'Bundler',
              target: 'ES2022',
              lib: ['ES2024'],
              types: ['bun-types'],
              skipLibCheck: true,
              // As Bun's own tsconfig: the README imports files by their `.ts` path.
              allowImportingTsExtensions: true,
              noEmit: true,
            },
            include: ['**/*.ts'],
            exclude: ['node_modules'],
          });
          const readme = yield* fs.readFileString(
            path.join(root, 'packages/board/README.md'),
          );
          for (const [file, text] of yield* readmeFiles(readme)) {
            const target = path.join(dir, file);
            yield* fs.makeDirectory(path.dirname(target), { recursive: true });
            yield* fs.writeFileString(target, text);
          }

          yield* run('bun', ['install'], { cwd: dir });
          for (const name of ['foldkit', 'vite', '@foldkit/vite-plugin']) {
            const installed = yield* fs.exists(
              path.join(dir, 'node_modules', name),
            );
            assert.isFalse(installed, `${name} is installed`);
          }
          yield* run('bunx', ['tsc', '--noEmit'], { cwd: dir });
        }).pipe(Effect.provide(BunServices.layer)),
      300_000,
    );
  });
