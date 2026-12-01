import { fileURLToPath } from 'node:url';

import * as BunChildProcessSpawner from '@effect/platform-bun/BunChildProcessSpawner';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { expect, layer } from '@effect/vitest';
import { Effect, FileSystem, Layer, Path, Schema, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

import type { ShoemakerConfigOptions } from '../src/index.ts';

const encodeJson = Schema.encodeUnknownEffect(
  Schema.fromJsonString(Schema.Json),
);
const entry = encodeJson(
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
const backdrop = "export const overlay = 'fixed inset-0 backdrop-blur-sm';\n";
const unexplainedImport = "export const lazy = () => import('./other.ts');\n";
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
    Effect.all([entry, encodeJson(options)], { concurrency: 1 }),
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
      // varlock is off, so raw env access is the repo's own business.
      expect(output).not.toContain('env-access(no-raw-env-access)');
      // web is off, so the backdrop-filter plugin is neither loaded nor enabled.
      expect(output).not.toContain('backdrop-filter');
      expect(status).toBe(1);
    }),
  );

  it.effect('points raw env access at varlock/env with varlock on', () =>
    Effect.gen(function* () {
      const { output } = yield* lint(
        'varlock',
        facade({ scope: 'probe', varlock: true }),
        { 'probe.ts': envRead },
      );
      expect(output).toContain('env-access(no-raw-env-access)');
      expect(output).toContain('Read it through `varlock/env`');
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
          varlock: true,
        }),
        { 'probe.tsx': envRead + backdrop },
      );
      expect(output).toContain('env-access(no-raw-env-access)');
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
            varlock: true,
            rules: {
              'env-access/no-raw-env-access': 'off',
              'dynamic-import/no-unexplained-dynamic-import': 'error',
            },
          }),
          {
            'probe.ts': envRead + unexplainedImport,
            'probe.test.ts': unexplainedImport,
          },
        );
        expect(reportsAt(output, 'probe.ts')).not.toContain(
          'env-access(no-raw-env-access)',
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
            varlock: true,
            ignorePatterns: ['skipped.ts'],
            overrides: [
              {
                files: ['*.ts'],
                excludeFiles: ['keep.ts'],
                rules: { 'env-access/no-raw-env-access': 'off' },
              },
            ],
          }),
          {
            'deep/nested/probe.ts': envRead,
            'deep/keep.ts': envRead,
            'deep/skipped.ts': envRead,
          },
        );
        // A glob without `/` matches at any depth in oxlint, and still does here.
        expect(reportsAt(output, 'deep/nested/probe.ts')).not.toContain(
          'env-access(no-raw-env-access)',
        );
        expect(reportsAt(output, 'deep/keep.ts')).toContain(
          'env-access(no-raw-env-access)',
        );
        expect(output).not.toContain('deep/skipped.ts');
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
            "export default await composer(shoemakerPreset({ scope: 'probe' }))\n" +
            "  .override('shoemaker/custom', { rules: { 'env-access/no-raw-env-access': 'off' } })\n" +
            "  .remove('shoemaker/tests');\n",
        ),
        {
          'probe.ts': envRead,
          'probe.test.ts': unexplainedImport,
        },
      );
      expect(reportsAt(output, 'probe.ts')).not.toContain(
        'env-access(no-raw-env-access)',
      );
      // Without shoemaker/tests, the dynamic-import off for tests is gone.
      expect(reportsAt(output, 'probe.test.ts')).toContain(
        'dynamic-import(no-unexplained-dynamic-import)',
      );
    }),
  );
});
