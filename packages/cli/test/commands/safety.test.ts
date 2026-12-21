import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Path, Record, String } from 'effect';

import { loadConfig } from '../../src/config/load.ts';
import type { ShoemakerConfig } from '../../src/config/schema.ts';
import { ensureCleanTree } from '../../src/engine/apply.ts';
import { readLock } from '../../src/engine/lock.ts';
import { makeRepo } from '../../src/engine/repo-live.ts';
import { Generate } from '../../src/engine/sync.ts';
import { jsonMerge } from '../../src/generators/shared.ts';
import { pkgIn } from '../checks/helpers.ts';
import { git, readText, run, scratch, withBun, writeText } from './helpers.ts';

// Command-level regression tests: shoemaker must never overwrite the user's
// work, and must not report its own output as a hand edit.

const emptyAggregate = {
  tasks: [],
  env: [],
  catalog: [],
  nixPackages: [],
  gitignore: [],
  ignore: [],
};

// A generator whose root package.json owns one script, `script` -> `command`.
const scriptGenerate =
  (script: string, command: string) => (config: ShoemakerConfig) => ({
    files: [
      jsonMerge('package.json', {
        name: config.name,
        scripts: { [script]: command },
      }),
    ],
    aggregate: emptyAggregate,
  });

const handWritten = `import { defineConfig } from 'shoemaker/config';

// Why we picked turbo: see ADR-7
const DESC = 'from a const';

export default defineConfig({
  name: 'my-repo',
  scope: 'my-repo',
  // keep in sync with README
  description: DESC,
  apps: [
    {
      name: 'api',
      kind: 'effect-api', // the first one
    },
  ],
  packages: [],
  taskRunner: 'turbo',
  secrets: 'none',
  infra: { kind: 'none' },
  ci: 'none',
  features: { changesets: false, agents: true, vscode: false },
  nixPackages: [],
  unmanaged: [],
});
`;

describe('add', () => {
  it.effect(
    'on a committed repo plans updates, not conflicts, and matches a fresh init',
    () =>
      withBun(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const dir = yield* scratch();
          yield* run(['init', '--yes', '--git', dir], []);
          const log = yield* git(dir, 'log', '--format=%s');
          assert.strictEqual(log.stdout, 'init via shoemaker\n');
          const status = yield* git(dir, 'status', '--porcelain');
          assert.strictEqual(status.stdout, '');

          const out: Array<string> = [];
          yield* run(['add', 'app', 'effect-api', '--cwd', dir], out);
          assert.notMatch(Array.join(out, '\n'), /conflict/u);
          const pkg = yield* readText(dir, 'package.json');
          const catalog = Record.keys(pkgIn(pkg).catalog);
          assert.include(catalog, 'effect');
          assert.deepStrictEqual(catalog, Array.sort(catalog, String.Order));
          yield* run(['sync', '--check', '--cwd', dir], []);

          // Upgraded and fresh repos are byte-identical.
          const fresh = yield* scratch();
          yield* run(
            ['init', '--yes', '--no-git', '--apps', 'effect-api', fresh],
            [],
          );
          // Seeds are written once and never updated, so they may differ.
          const freshRepo = yield* makeRepo(fresh);
          const lock = yield* readLock(freshRepo);

          const files = Array.flatMap(
            Record.toEntries(lock?.files ?? {}),
            ([file, entry]) => (entry.strategy === 'seed' ? [] : [file]),
          );

          assert.isAbove(files.length, 20);

          for (const file of files) {
            const target = path.join(fresh, file);
            const upgradedText = yield* readText(dir, file);
            const freshText = yield* fs.readFileString(target);
            assert.strictEqual(upgradedText, freshText, file);
          }
        }),
      ),
    60_000,
  );

  it.effect(
    'edits a hand-written config in place, keeping comments and consts',
    () =>
      withBun(
        Effect.gen(function* () {
          const dir = yield* scratch();
          yield* writeText(dir, 'shoemaker.config.ts', handWritten);
          yield* run(
            ['add', 'app', 'effect-cli', '--allow-dirty', '--cwd', dir],
            [],
          ).pipe(Effect.provideService(Generate, scriptGenerate('x', 'y')));
          const source = yield* readText(dir, 'shoemaker.config.ts');
          assert.strictEqual(
            source,
            String.replace(
              "      kind: 'effect-api', // the first one\n    },\n",
              "      kind: 'effect-api', // the first one\n    },\n    {\n      name: 'cli',\n      kind: 'effect-cli',\n    },\n",
            )(handWritten),
          );
          const config = yield* loadConfig(dir);
          assert.strictEqual(config.description, 'from a const');
          assert.deepStrictEqual(
            Array.map(config.apps, (app) => app.name),
            ['api', 'cli'],
          );

          yield* run(
            ['add', 'package', 'core', '--allow-dirty', '--cwd', dir],
            [],
          ).pipe(Effect.provideService(Generate, scriptGenerate('x', 'y')));
          const configText = yield* readText(dir, 'shoemaker.config.ts');
          assert.include(
            configText,
            "  packages: [\n    {\n      name: 'core',\n      kind: 'library',\n    },\n  ],",
          );
        }),
      ),
  );

  it.effect(
    'writes nothing and prints the entry when it cannot edit safely',
    () =>
      withBun(
        Effect.gen(function* () {
          const dir = yield* scratch();

          const computed = String.replace(
            / {2}apps: \[[\s\S]*?\n {2}\],/u,
            '  apps: APPS,',
          )(
            String.replace(
              'const DESC',
              "const APPS = [{ name: 'api', kind: 'effect-api' as const }];\nconst DESC",
            )(handWritten),
          );

          yield* writeText(dir, 'shoemaker.config.ts', computed);
          const out: Array<string> = [];

          const error = yield* Effect.flip(
            run(
              ['add', 'app', 'effect-cli', '--allow-dirty', '--cwd', dir],
              out,
            ).pipe(Effect.provideService(Generate, scriptGenerate('x', 'y'))),
          );

          assert.strictEqual(
            error._tag,
            'shoemaker/commands/shared/CommandFailed',
          );
          const configText = yield* readText(dir, 'shoemaker.config.ts');
          assert.strictEqual(configText, computed);
          assert.include(
            Array.join(out, '\n'),
            "{ name: 'cli', kind: 'effect-cli' },",
          );
        }),
      ),
  );
});

describe('clean-tree check', () => {
  it.effect(
    'passes outside git and fails closed when git cannot report status',
    () =>
      withBun(
        Effect.gen(function* () {
          const dir = yield* scratch();
          yield* writeText(dir, 'a.txt', 'a\n');
          yield* ensureCleanTree(dir);
          yield* git(dir, 'init', '-q');
          yield* git(dir, 'add', '-A');
          yield* git(dir, 'commit', '-qm', 'init');
          yield* ensureCleanTree(dir);
          yield* writeText(dir, '.git/index', 'not an index');
          const error = yield* Effect.flip(ensureCleanTree(dir));
          assert.strictEqual(
            error._tag,
            'shoemaker/engine/apply/DirtyTreeError',
          );
          assert.include(error.message, 'Could not check');
        }),
      ),
  );
});
