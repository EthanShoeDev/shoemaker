import { fileURLToPath } from 'node:url';

import * as BunChildProcessSpawner from '@effect/platform-bun/BunChildProcessSpawner';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { expect, layer } from '@effect/vitest';
import { Effect, FileSystem, Layer, Path, Schema, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import type { ShoemakerConfigOptions } from '../src/index.ts';

const Json = Schema.fromJsonString(Schema.Json);

const entry = Schema.encodeUnknownEffect(Json)(
  fileURLToPath(new URL('../src/index.ts', import.meta.url)),
);

const oxlintBin = fileURLToPath(
  new URL('bin/oxlint', import.meta.resolve('oxlint/package.json')),
);

// The Bun layers re-export @effect/platform-node-shared, so they run under
// vitest's node host too.
const services = BunChildProcessSpawner.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(BunFileSystem.layer, BunPath.layer)),
);

const envRead = 'export const port = process.env.PORT;\n';

const effectEnvRead = [
  "import { Effect } from 'effect';",
  'export const loadKey = Effect.gen(function* () {',
  '  yield* Effect.void;',
  '  return process.env.API_KEY;',
  '});',
  '',
].join('\n');

const backdrop = "export const overlay = 'fixed inset-0 backdrop-blur-sm';\n";
const unexplainedImport = "export const lazy = () => import('./other.ts');\n";

const indirection = [
  "import { Effect } from 'effect';",
  'const addOne = (value: number) => value + 1;',
  'const save = () => Effect.runPromise(Effect.void);',
  'export const two = addOne(1);',
  'export const saved = Effect.promise(() => save());',
  '',
].join('\n');

const effectIssues = [
  "import { Effect, Schema } from 'effect';",
  "export class Missing extends Schema.TaggedError<Missing>()('Missing', {}) {}",
  'export const all = Effect.fn(function* (ids: Array<string>) {',
  '  for (const id of ids) yield* Effect.log(id);',
  '});',
  'export const loaded = Effect.runPromise(all([]).pipe(Effect.orDie));',
  'export const parsed = () => { try { return 1; } catch { return 0; } };',
  '',
].join('\n');

const effectRules = [
  'effect-edges(effect-run-at-edges)',
  'effect-failures(no-effect-or-die)',
  'effect-failures(no-try-catch)',
  'effect-loops(no-yield-in-loop)',
  'effect-logs(log-event-name)',
];

const reactIssues = [
  'export const List = ({ items }: { items: Array<string> }) => (',
  '  <ul>{items.map((item, i) => <li key={i}>{item}</li>)}<input autoFocus /></ul>',
  ');',
  '',
].join('\n');

const expectLoaded = (output: string) => {
  expect(output).not.toMatch(/failed to (load|parse)|unknown rule|not found/iu);
};

// Runs the real oxlint binary with `config` (the body of oxlint.config.ts)
// over `files`, so plugin resolution, rule names, option schemas and override
// order are checked by oxlint itself rather than by a reimplementation.
const lint = Effect.fnUntraced(function* (
  name: string,
  config: Effect.Effect<string, Schema.SchemaError>,
  files: Record<string, string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const dir = yield* fs.makeTempDirectoryScoped({
    prefix: `shoemaker-oxlint-config-${name}-`,
  });

  const text = yield* config;
  yield* fs.writeFileString(path.join(dir, 'oxlint.config.ts'), text);

  for (const [file, source] of Object.entries(files)) {
    yield* fs.makeDirectory(path.dirname(path.join(dir, file)), {
      recursive: true,
    });
    yield* fs.writeFileString(path.join(dir, file), source);
  }

  const handle = yield* spawner.spawn(
    ChildProcess.make(
      process.execPath,
      // `-f unix` pins the `file:line:col` format reportsAt parses; oxlint
      // otherwise picks its reporter from the environment (agents get a
      // compact one, terminals the graphical one).
      [
        oxlintBin,
        '-f',
        'unix',
        '-c',
        'oxlint.config.ts',
        ...Object.keys(files),
      ],
      { cwd: dir },
    ),
  );

  const [stdout, stderr, status] = yield* Effect.all(
    [
      handle.stdout.pipe(Stream.decodeText, Stream.mkString),
      handle.stderr.pipe(Stream.decodeText, Stream.mkString),
      handle.exitCode,
    ],
    { concurrency: 3 },
  );

  const output = `${stdout}${stderr}`;
  expectLoaded(output);

  return { status: Number(status), output };
});

const facade = (options: ShoemakerConfigOptions) =>
  Effect.map(
    Effect.all([entry, Schema.encodeUnknownEffect(Json)(options)], {
      concurrency: 1,
    }),
    ([from, text]) =>
      `import { defineShoemakerConfig } from ${from};\n` +
      `export default defineShoemakerConfig(${text});\n`,
  );

/** `file:line` → every rule reported there. */
const reportsAt = (output: string, file: string) =>
  output
    .split('\n')
    .filter((line) => line.startsWith(`${file}:`))
    // unix format: `file:line:col: message [Error/plugin(rule)]`
    .map((line) => line.replace(/^.*\[\w+\/([^\]]+)\]$/u, '$1'));

layer(services)('defineShoemakerConfig under oxlint', (it) => {
  it.effect('loads the minimal config without the optional rules', () =>
    Effect.gen(function* () {
      const { status, output } = yield* lint(
        'minimal',
        facade({ scope: 'probe' }),
        {
          'probe.tsx': envRead + backdrop,
        },
      );

      expect(output).not.toContain('env-access');
      // web is off, so the backdrop-filter plugin is neither loaded nor enabled.
      expect(output).not.toContain('backdrop-filter');
      expect(status).toBe(1);
    }),
  );

  it.effect('reports a renamed Effect import, not a namespace import', () =>
    Effect.gen(function* () {
      const { output } = yield* lint(
        'effect-imports',
        facade({ scope: 'probe' }),
        {
          'named.ts':
            "import { Array as Arr } from 'effect';\nexport const head = Arr.head;\n",
          'deep.ts':
            "import * as Arr from 'effect/Array';\nexport const head = Arr.head;\n",
        },
      );

      expect(reportsAt(output, 'named.ts')).toContain(
        'effect-imports(no-renamed-effect-import)',
      );
      expect(reportsAt(output, 'deep.ts')).not.toContain(
        'effect-imports(no-renamed-effect-import)',
      );
    }),
  );

  it.effect(
    'reports process.env inside Effect.gen and allows it at module level in Vite config',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

        const dir = yield* fs.makeTempDirectoryScoped({
          prefix: 'shoemaker-oxlint-config-env-effect-',
        });

        const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
        yield* fs.symlink(
          path.join(repoRoot, 'node_modules'),
          path.join(dir, 'node_modules'),
        );
        yield* fs.writeFileString(
          path.join(dir, 'tsconfig.json'),
          '{"compilerOptions":{"module":"ESNext","moduleResolution":"Bundler","target":"ESNext","strict":true,"noEmit":true,"types":["node"]}}\n',
        );
        const text = yield* facade({ scope: 'probe' });
        yield* fs.writeFileString(path.join(dir, 'oxlint.config.ts'), text);
        yield* fs.writeFileString(path.join(dir, 'app.ts'), effectEnvRead);
        yield* fs.writeFileString(path.join(dir, 'vite.config.ts'), envRead);

        const handle = yield* spawner.spawn(
          ChildProcess.make(
            process.execPath,
            [
              oxlintBin,
              '-f',
              'unix',
              '-c',
              'oxlint.config.ts',
              'app.ts',
              'vite.config.ts',
            ],
            { cwd: dir },
          ),
        );

        const [stdout, stderr] = yield* Effect.all(
          [
            handle.stdout.pipe(Stream.decodeText, Stream.mkString),
            handle.stderr.pipe(Stream.decodeText, Stream.mkString),
            handle.exitCode,
          ],
          { concurrency: 3 },
        );

        const output = `${stdout}${stderr}`;
        expectLoaded(output);
        expect(reportsAt(output, 'app.ts')).toContain(
          'effecttsgo(process-env-in-effect)',
        );
        expect(reportsAt(output, 'vite.config.ts')).not.toContain(
          'effecttsgo(process-env-in-effect)',
        );
        expect(reportsAt(output, 'vite.config.ts')).not.toContain(
          'effecttsgo(process-env)',
        );
      }),
  );

  it.effect('loads every optional plugin when every flag is on', () =>
    Effect.gen(function* () {
      const { status, output } = yield* lint(
        'everything',
        facade({
          scope: 'probe',
          react: true,
          tanstackRouter: true,
          tanstackQuery: true,
          playwright: true,
          testingLibrary: true,
          web: true,
        }),
        { 'probe.tsx': envRead + backdrop },
      );

      expect(output).toContain('backdrop-filter(no-backdrop-filter)');
      expect(status).toBe(1);
    }),
  );

  it.effect('allows PascalCase module names only with effectUi on', () =>
    Effect.gen(function* () {
      const files = { 'Counter.ts': 'export const count = 1;\n' };

      const without = yield* lint(
        'no-effect-ui',
        facade({ scope: 'probe' }),
        files,
      );

      expect(reportsAt(without.output, 'Counter.ts')).toContain(
        'unicorn(filename-case)',
      );

      const withEffectUi = yield* lint(
        'effect-ui',
        facade({ scope: 'probe', effectUi: true }),
        files,
      );

      expect(reportsAt(withEffectUi.output, 'Counter.ts')).not.toContain(
        'unicorn(filename-case)',
      );
    }),
  );

  // flat-config enables every built-in plugin, so only the category's plugin
  // list keeps React rules out of a repo without React.
  it.effect('reports react and jsx-a11y rules only with react on', () =>
    Effect.gen(function* () {
      const files = { 'list.tsx': reactIssues };

      const without = yield* lint(
        'no-react',
        facade({ scope: 'probe' }),
        files,
      );

      expect(without.output).not.toMatch(/\b(react|react-perf|jsx-a11y)\(/u);

      const withReact = yield* lint(
        'react',
        facade({ scope: 'probe', react: true }),
        files,
      );

      expect(withReact.output).toContain('react(no-array-index-key)');
      expect(withReact.output).toContain('jsx-a11y(no-autofocus)');
    }),
  );

  it.effect(
    'applies project rules after the shared rules and before the shared overrides',
    () =>
      Effect.gen(function* () {
        const { output } = yield* lint(
          'project-rules',
          facade({
            scope: 'probe',
            web: true,
            rules: {
              'backdrop-filter/no-backdrop-filter': 'off',
              'dynamic-import/no-unexplained-dynamic-import': 'error',
            },
          }),
          {
            'probe.ts': backdrop + unexplainedImport,
            'probe.test.ts': unexplainedImport,
          },
        );

        expect(reportsAt(output, 'probe.ts')).not.toContain(
          'backdrop-filter(no-backdrop-filter)',
        );
        expect(reportsAt(output, 'probe.ts')).toContain(
          'dynamic-import(no-unexplained-dynamic-import)',
        );
        // The shared test override still wins, as it did over oxlint's root rules.
        expect(reportsAt(output, 'probe.test.ts')).not.toContain(
          'dynamic-import(no-unexplained-dynamic-import)',
        );
      }),
  );

  it.effect(
    'keeps oxlint glob semantics for oxlint-style overrides and ignores',
    () =>
      Effect.gen(function* () {
        const { output } = yield* lint(
          'project-globs',
          facade({
            scope: 'probe',
            web: true,
            ignorePatterns: ['skipped.ts'],
            overrides: [
              {
                files: ['*.ts'],
                excludeFiles: ['keep.ts'],
                rules: { 'backdrop-filter/no-backdrop-filter': 'off' },
              },
            ],
          }),
          {
            'deep/nested/probe.ts': backdrop,
            'deep/keep.ts': backdrop,
            'deep/skipped.ts': backdrop,
          },
        );

        // A glob without `/` matches at any depth in oxlint, and still does here.
        expect(reportsAt(output, 'deep/nested/probe.ts')).not.toContain(
          'backdrop-filter(no-backdrop-filter)',
        );
        expect(reportsAt(output, 'deep/keep.ts')).toContain(
          'backdrop-filter(no-backdrop-filter)',
        );
        expect(output).not.toContain('deep/skipped.ts');
      }),
  );

  it.effect('leaves the helpers of vendored code as upstream wrote them', () =>
    Effect.gen(function* () {
      const { output } = yield* lint('vendored', facade({ scope: 'probe' }), {
        'src/own.ts': indirection,
        'src/vendor/upstream/theirs.ts': indirection,
      });

      const rules = [
        'indirection(no-needless-indirection)',
        'detached-run(no-detached-effect-run)',
      ];

      const theirs = reportsAt(output, 'src/vendor/upstream/theirs.ts');
      expect(reportsAt(output, 'src/own.ts')).toEqual(
        expect.arrayContaining(rules),
      );

      for (const name of rules) expect(theirs).not.toContain(name);
    }),
  );

  it.effect(
    'keeps Effect code typed and run at its entry points, but not in tests',
    () =>
      Effect.gen(function* () {
        const { output } = yield* lint('effect', facade({ scope: 'probe' }), {
          'package.json': '{ "name": "@probe/app" }',
          'src/own.ts': effectIssues,
          'test/own.test.ts': effectIssues,
          'src/bin.ts': effectIssues,
          'scripts/seed.ts': effectIssues,
          'src/api.runtime.ts': effectIssues,
        });

        expect(reportsAt(output, 'src/own.ts')).toEqual(
          expect.arrayContaining([
            ...effectRules,
            'error-tags(deterministic-error-tag)',
          ]),
        );

        const tests = reportsAt(output, 'test/own.test.ts');

        for (const name of effectRules) expect(tests).not.toContain(name);

        for (const entry of [
          'src/bin.ts',
          'scripts/seed.ts',
          'src/api.runtime.ts',
        ]) {
          const reports = reportsAt(output, entry);

          expect(reports).not.toContain('effect-edges(effect-run-at-edges)');
          expect(reports).toContain('effect-failures(no-effect-or-die)');
        }
      }),
  );

  it.effect('bans packages Effect replaces, and the repo can add more', () =>
    Effect.gen(function* () {
      const { output } = yield* lint(
        'banned-imports',
        facade({
          scope: 'probe',
          bannedImports: [{ packages: ['left-pad'], message: 'Use padStart.' }],
        }),
        {
          'banned.ts': [
            "import 'jsonc-parser';",
            "import 'json5/lib/parse';",
            "import 'js-yaml';",
            "import '@iarna/toml';",
            "import 'zod/mini';",
            "export * from 'valibot';",
            "import 'left-pad';",
            '',
          ].join('\n'),
          'allowed.ts': [
            "import type { Infer } from 'zod';",
            "import './toml.ts';",
            "import '@scope/toml';",
            "import 'zod-to-json-schema';",
            'export type T = Infer;',
            '',
          ].join('\n'),
          'src/vendor/upstream.ts': "import 'yaml';\n",
          'probe.test.ts': "import 'yaml';\n",
        },
      );

      const rule = 'eslint(no-restricted-imports)';

      const bans = (file: string) =>
        reportsAt(output, file).filter((name) => name === rule).length;

      expect(bans('banned.ts')).toBe(7);
      expect(bans('allowed.ts')).toBe(0);
      expect(bans('src/vendor/upstream.ts')).toBe(0);
      expect(bans('probe.test.ts')).toBe(1);
    }),
  );
  it.effect('keeps the shared bans in an override that sets the rule', () =>
    Effect.gen(function* () {
      const { output } = yield* lint(
        'banned-imports-override',
        Effect.map(
          entry,
          (from) =>
            `import { defineShoemakerConfig, effectReplacements, restrictedImports } from ${from};\n` +
            'export default defineShoemakerConfig({\n' +
            "  scope: 'probe',\n" +
            "  overrides: [{ files: ['client/**'], rules: restrictedImports([\n" +
            '    ...effectReplacements,\n' +
            "    { packages: ['node:fs'], importNames: ['readFileSync'], message: 'Async only.' },\n" +
            '  ]) }],\n' +
            '});\n',
        ),
        {
          'client/c.ts': [
            "import 'zod';",
            "import { readFileSync } from 'node:fs';",
            "import { readFile } from 'node:fs';",
            'export const read = [readFileSync, readFile];',
            '',
          ].join('\n'),
        },
      );

      const lines = output
        .split('\n')
        .filter(
          (line) =>
            line.startsWith('client/c.ts:') &&
            line.includes('no-restricted-imports'),
        );

      expect(lines.map((line) => line.split(':')[1])).toEqual(['1', '2']);
    }),
  );
});

layer(services)('shoemakerPreset with the composer', (it) => {
  it.effect('overrides and removes blocks by name', () =>
    Effect.gen(function* () {
      const { output } = yield* lint(
        'composer',
        Effect.map(
          entry,
          (from) =>
            `import { composer, shoemakerPreset } from ${from};\n` +
            "export default await composer(shoemakerPreset({ scope: 'probe', web: true }))\n" +
            "  .override('shoemaker/web', { rules: { 'backdrop-filter/no-backdrop-filter': 'off' } })\n" +
            "  .remove('shoemaker/tests');\n",
        ),
        {
          'probe.ts': backdrop,
          'probe.test.ts': unexplainedImport,
        },
      );

      expect(reportsAt(output, 'probe.ts')).not.toContain(
        'backdrop-filter(no-backdrop-filter)',
      );
      // Without shoemaker/tests, the dynamic-import off for tests is gone.
      expect(reportsAt(output, 'probe.test.ts')).toContain(
        'dynamic-import(no-unexplained-dynamic-import)',
      );
    }),
  );
});
