import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  Array,
  Effect,
  FileSystem,
  Path,
  Predicate,
  Record,
  Result,
  String,
} from 'effect';

import {
  readJsonObject,
  stringRecord,
  writeJson,
} from '../../../scripts/lib/json.ts';
import { repoRoot } from '../../../scripts/lib/packages.ts';
import { run } from '../../../scripts/lib/run.ts';
import { isJsonRecord } from '../src/engine/json.ts';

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
  'package/server/src/board-worker.ts',
  'package/web/src/worker.ts',
  'package/skills/board/SKILL.md',
];

/**
 * The README's files: each ```ts block whose first line is `// <path>`, by
 * that path. A host copies them as they are, so they must typecheck together.
 */
const readmeFiles = Effect.fnUntraced(function* (readme: string) {
  const blocks = Array.map(
    globalThis.Array.from(
      String.matchAll(/```ts\n\/\/ (\S+\.ts)\n[\s\S]*?```/gu)(readme),
    ),
    (match) => [match[1] ?? '', String.slice(6, -3)(match[0])] as const,
  );

  const paths = Array.map(blocks, ([file]) => file);

  if (Array.dedupe(paths).length !== paths.length) {
    return yield* Effect.die(
      `README.md names a file twice: ${Array.join(paths, ', ')}`,
    );
  }

  if (!Array.contains(paths, 'alchemy.run.ts')) {
    return yield* Effect.die('README.md has no alchemy.run.ts example');
  }

  return blocks;
});

/**
 * A host module that shares the board's client between its routes. Emitted
 * alone, as an app package is, its declarations name the board's types only
 * through `/client`, the one subpath it imports.
 */
const SHARED_CLIENT = `import { Layer } from 'effect';
import * as BoardClient from 'shoemaker-board/client';

export const BoardBinding = BoardClient.layerBinding({ actor: 'site-agent' });
export const SignedIn = BoardBinding.pipe(
  Layer.provide(BoardClient.BoardTokenLive),
);
`;

/** `[name, local]` for each item of an `import { … }` or `export { … }`. */
const specifiers = (list: string) =>
  Array.map(
    Array.filter(
      Array.map(String.split(list, ','), String.trim),
      String.isNonEmpty,
    ),
    (item) => {
      const [name, local] = String.split(
        String.replace(/^type /u, '')(item),
        ' as ',
      );

      return [name, local ?? name] as const;
    },
  );

const listed = (pattern: RegExp, text: string) =>
  Array.flatMap(
    globalThis.Array.from(String.matchAll(pattern)(text)),
    (match) => specifiers(match[1] ?? ''),
  );

/**
 * Why a host emitting declarations for code built from the board would fail
 * with TS2883: a type declared in a shared chunk that no subpath maps. Each
 * subpath's declarations must export what they import from a chunk, so a host
 * file that imports the subpath names those types through it, and each chunk
 * must export all it declares, so some subpath can.
 */
const unnameable = Effect.fnUntraced(function* (pkg: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const manifest = yield* readJsonObject(path.join(pkg, 'package.json'));

  const entries = Array.filterMap(
    Record.values(Predicate.isObject(manifest.exports) ? manifest.exports : {}),
    (target) =>
      Predicate.hasProperty(target, 'types') && Predicate.isString(target.types)
        ? Result.succeed(path.normalize(path.join(pkg, target.types)))
        : Result.failVoid,
  );

  const dist = path.join(pkg, 'dist');
  const listing = yield* fs.readDirectory(dist);
  const files = Array.filter(listing, String.endsWith('.d.mts'));
  const problems: Array<string> = [];

  for (const file of files) {
    const text = yield* fs.readFileString(path.join(dist, file));

    const exported = Array.map(
      listed(/export \{([^}]*)\}/gu, text),
      ([name]) => name,
    );

    if (Array.contains(entries, path.join(dist, file))) {
      for (const [, local] of listed(/import \{([^}]*)\} from "\.\//gu, text)) {
        if (!Array.contains(exported, local)) {
          problems.push(`${file} uses ${local} without exporting it`);
        }
      }
    } else {
      for (const match of String.matchAll(
        /^(?:declare )?(?:class|interface|type|const|function) ([\w$]+)/gmu,
      )(text)) {
        const name = match[1] ?? '';

        if (
          !String.endsWith('_base')(name) &&
          !Array.contains(exported, name)
        ) {
          problems.push(`${file} declares ${name} without exporting it`);
        }
      }
    }
  }

  return problems;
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
      'installs without Vite, its README files typecheck, and a host can emit declarations from it',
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
            String.replace('file:', '')(tarball),
          ]);

          const files = String.split(listed, '\n');

          for (const file of SHIPPED) assert.include(files, file);

          const { workspaces } = yield* readJsonObject(
            path.join(root, 'package.json'),
          );

          const rootCatalog = stringRecord(
            isJsonRecord(workspaces) ? workspaces.catalog : {},
          );

          const pinned = Record.fromEntries(
            Array.map(
              PEERS,
              (name) => [name, rootCatalog[name] ?? ''] as const,
            ),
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
            exclude: ['node_modules', 'emit'],
          });
          yield* fs.makeDirectory(path.join(dir, 'shared'));
          yield* fs.writeFileString(
            path.join(dir, 'shared/board.ts'),
            SHARED_CLIENT,
          );
          yield* writeJson(path.join(dir, 'tsconfig.emit.json'), {
            extends: './tsconfig.json',
            compilerOptions: {
              noEmit: false,
              declaration: true,
              emitDeclarationOnly: true,
              rootDir: 'shared',
              outDir: 'emit',
            },
            include: [],
            files: ['shared/board.ts'],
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
          const vite = yield* fs.exists(path.join(dir, 'node_modules', 'vite'));
          assert.isFalse(vite, 'vite is installed');
          yield* run('bunx', ['tsc', '--noEmit'], { cwd: dir });

          const problems = yield* unnameable(
            path.join(dir, 'node_modules', BOARD),
          );

          assert.deepStrictEqual(problems, []);
          yield* run('bunx', ['tsc', '-p', 'tsconfig.emit.json'], { cwd: dir });
        }).pipe(Effect.provide(BunServices.layer)),
      300_000,
    );
  });
