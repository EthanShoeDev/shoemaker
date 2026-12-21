import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Path, String } from 'effect';

import { loadConfig } from '../../../src/config/load.ts';
import { renderConfigFile } from '../../../src/config/render.ts';
import {
  defaultConfig,
  type ShoemakerConfig,
} from '../../../src/config/schema.ts';
import { runCapture } from '../../../src/engine/process.ts';
import { WIKI_PACKAGE } from '../../../src/generators/wiki/index.ts';
import {
  git,
  readText,
  run,
  scratch,
  writeText,
} from '../../commands/helpers.ts';
import { record } from '../files.ts';
import { render } from './fixtures.ts';

const SEEDS = [
  'wiki/index.md',
  'wiki/status.md',
  'wiki/map.md',
  'wiki/lessons.md',
  'wiki/llms.txt',
];

const off = defaultConfig('sample');

const on: ShoemakerConfig = {
  ...off,
  description: 'A sample: with a colon',
  wiki: { hosting: 'local' },
};

const sync = (dir: string, config: ShoemakerConfig) =>
  Effect.gen(function* () {
    yield* writeText(dir, 'shoemaker.config.ts', renderConfigFile(config));
    yield* run(['sync', '--allow-dirty', '--cwd', dir], []);
  });

describe('wiki', () => {
  it('writes nothing without the wiki key', () => {
    const { files, json } = render(off);

    assert.isFalse(
      Array.some(files, (f) => String.startsWith('wiki/')(f.path)),
    );

    const root = json('package.json');

    assert.notProperty(record(root.scripts), 'wiki:check');
    assert.notProperty(record(root.devDependencies), WIKI_PACKAGE);

    const tasks = record(render(off).json('turbo.jsonc').tasks);

    assert.notInclude(
      record(tasks['//#lint:check:root']).dependsOn,
      '//#wiki:check',
    );
  });

  it('seeds the pages, and runs the check in lint:check and the catalog in lint', () => {
    const { file, json } = render(on);

    for (const path of SEEDS) assert.strictEqual(file(path).strategy, 'seed');

    const root = json('package.json');

    assert.deepInclude(record(root.scripts), {
      'wiki:dev': 'wiki dev',
      'wiki:build': 'wiki build',
      'wiki:check': 'wiki check',
      'wiki:catalog': 'wiki catalog',
    });

    assert.strictEqual(record(root.devDependencies)[WIKI_PACKAGE], 'catalog:');

    const tasks = record(json('turbo.jsonc').tasks);

    assert.include(
      record(tasks['//#lint:check:root']).dependsOn,
      '//#wiki:check',
    );
    assert.include(record(tasks['//#lint:root']).dependsOn, '//#wiki:catalog');
    assert.isFalse(record(tasks['//#wiki:check']).cache);

    const nx = record(
      render({ ...on, taskRunner: 'nx' }).json('project.json').targets,
    );

    assert.include(record(nx['lint:check:root']).dependsOn, 'wiki:check');
  });

  it('tells agents to read the catalog, check and verify, only with a wiki', () => {
    const agents = render(on).text('AGENTS.md');

    assert.include(agents, 'shoemaker:begin wiki');
    assert.include(agents, '`wiki/llms.txt`');
    assert.include(agents, '`wiki check`');
    assert.include(agents, '`bunx wiki verify <page>`');
    assert.notInclude(render(off).text('AGENTS.md'), 'shoemaker:begin wiki');
  });

  it.effect('the README documents a wiki config that loads', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;

      const readme = yield* readText(
        path.resolve(import.meta.dirname, '../../../../..'),
        'README.md',
      );

      const [, snippet = ''] =
        /```ts\n {2}\/\/ in shoemaker\.config\.ts\n([\s\S]*?) {2}```/u.exec(
          readme,
        ) ?? [];

      assert.include(snippet, 'wiki: {');

      const rendered = renderConfigFile({
        ...off,
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' },
      });

      const dir = yield* scratch();

      yield* writeText(
        dir,
        'shoemaker.config.ts',
        String.replace(/\}\);\n$/u, `${snippet}});\n`)(rendered),
      );

      const loaded = yield* loadConfig(dir);

      assert.deepStrictEqual(loaded.wiki, {
        hosting: 'cloudflare',
        visibility: 'private',
        domain: 'wiki.example.com',
      });
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it('runs wiki:check in CI with the full history', () => {
    const workflow = render(on).text('.github/workflows/ci.yml');
    const lint = String.split(workflow, '\n  test:')[0] ?? '';

    assert.include(lint, "# wiki:check reads the commits since each page's");
    assert.include(lint, 'fetch-depth: 0');
    assert.include(lint, "'//#lint:check:root'");
  });

  describe('the stack', () => {
    const cloudflare: ShoemakerConfig = {
      ...off,
      secrets: 'infisical',
      infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' },
    };

    const stack = (
      config: ShoemakerConfig,
      installed: ReadonlyArray<string> = [],
    ) => render(config, installed).text('alchemy.run.ts');

    it('declares no wiki for a local one', () => {
      const text = stack({ ...cloudflare, wiki: { hosting: 'local' } });

      assert.notInclude(text, 'shoemaker-wiki');
      assert.notInclude(text, 'Wiki(');
    });

    it('declares a private wiki and adds its allow list to the secrets', () => {
      const text = stack({ ...cloudflare, wiki: { hosting: 'cloudflare' } });

      assert.include(
        text,
        "import { Wiki, WikiAllowedEmails } from 'shoemaker-wiki/alchemy';",
      );
      assert.include(
        text,
        'const wiki = yield* Wiki({\n      root: import.meta.dirname,\n    });',
      );
      assert.include(text, '      wiki: wiki.url,');
      assert.include(
        text,
        '[RootSecrets, ownedSecrets, { WikiAllowedEmails }]',
      );
      assert.notInclude(text, 'Board');

      const root = render({
        ...cloudflare,
        wiki: { hosting: 'cloudflare' },
      }).json('package.json');

      assert.strictEqual(
        record(root.devDependencies)['shoemaker-alchemy'],
        'catalog:',
      );
    });

    it('declares a public wiki at its domain, with no allow list', () => {
      const text = stack({
        ...cloudflare,
        wiki: {
          hosting: 'cloudflare',
          visibility: 'public',
          domain: 'wiki.example.com',
        },
      });

      assert.include(text, "import { Wiki } from 'shoemaker-wiki/alchemy';");
      assert.include(text, "      visibility: 'public',");
      assert.include(text, "      domain: 'wiki.example.com',");
      assert.notInclude(text, 'WikiAllowedEmails');
    });

    it('reads a private allow list from the environment without a secrets manager', () => {
      const text = stack({
        ...cloudflare,
        secrets: 'none',
        wiki: { hosting: 'cloudflare' },
      });

      assert.include(text, "import { Wiki } from 'shoemaker-wiki/alchemy';");
      assert.notInclude(text, 'secretDefinitions');
    });

    it('links thread references to the board a repo depends on', () => {
      const config = {
        ...cloudflare,
        wiki: { hosting: 'cloudflare' },
      } as const;

      const text = stack(config, ['shoemaker-board']);

      assert.include(text, "import { Board } from 'shoemaker-board/alchemy';");
      assert.include(
        text,
        'Layer.mergeAll(Cloudflare.providers(), DomainCloudflare.providers())',
      );
      assert.include(text, '    const board = yield* Board();');
      assert.include(text, '      boardAppUrl: board.appUrl,');
      assert.include(text, '      boardApp: board.appUrl,');

      const root = render(config, ['shoemaker-board']).json('package.json');

      assert.strictEqual(
        record(root.devDependencies)['@alchemy.run/domain'],
        'catalog:',
      );
    });
  });

  it.effect(
    'seeds pass wiki check, are written once, and keep their edits',
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const dir = yield* scratch();

        yield* sync(dir, on);
        yield* git(dir, 'init', '--quiet');

        // The workspace's own wiki bin, as a host's `wiki:check` runs it.
        const bin = path.resolve(
          import.meta.dirname,
          '../../../../wiki/src/bin.ts',
        );

        const checked = yield* runCapture('bun', [bin, 'check'], dir);

        assert.deepStrictEqual(checked, {
          code: 0,
          stdout: 'wiki: no problems\n',
          stderr: '',
        });

        const seeded = yield* readText(dir, 'wiki/status.md');
        const edited = `${seeded}\nShipped.\n`;

        yield* writeText(dir, 'wiki/status.md', edited);
        yield* sync(dir, on);

        const kept = yield* readText(dir, 'wiki/status.md');

        assert.strictEqual(kept, edited);
        yield* run(['sync', '--check', '--allow-dirty', '--cwd', dir], []);
      }).pipe(Effect.provide(BunServices.layer)),
    60_000,
  );
});
