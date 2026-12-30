import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Effect, Path, String } from 'effect';

import { loadConfig } from '../../../src/config/load.ts';
import { renderConfigFile } from '../../../src/config/render.ts';
import {
  defaultConfig,
  type ShoemakerConfig,
} from '../../../src/config/schema.ts';
import { runCapture } from '../../../src/engine/process.ts';
import {
  git,
  readText,
  run,
  scratch,
  writeText,
} from '../../commands/helpers.ts';
import { record } from '../files.ts';
import { render } from './fixtures.ts';

const off = defaultConfig('sample');

const on: ShoemakerConfig = {
  ...off,
  description: 'A sample: with a colon',
  wiki: { hosting: 'local' },
};

const sync = (dir: string, config: ShoemakerConfig) =>
  Effect.gen(function* () {
    const configText = yield* renderConfigFile(config);
    yield* writeText(dir, 'shoemaker.config.ts', configText);
    yield* run(['sync', '--allow-dirty', '--cwd', dir], []);
  });

describe('wiki', () => {
  it.effect('the configuration page documents configs that load', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;

      const page = yield* readText(
        path.resolve(import.meta.dirname, '../../../../..'),
        'wiki/configuration.md',
      );

      const [, example = ''] =
        /```ts\n(import \{ defineConfig[\s\S]*?)```/u.exec(page) ?? [];

      const exampleDir = yield* scratch();
      yield* writeText(exampleDir, 'shoemaker.config.ts', example);
      assert.strictEqual((yield* loadConfig(exampleDir)).name, 'my-app');

      const [, snippet = ''] =
        /```ts title="shoemaker\.config\.ts"\n([\s\S]*?)```/u.exec(page) ?? [];

      assert.include(snippet, 'wiki: {');

      const rendered = yield* renderConfigFile({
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

  it('runs wiki:check, uncached, in the root lint check of both task runners', () => {
    const tasks = record(render(on).json('turbo.jsonc').tasks);
    assert.include(
      record(tasks['//#lint:check:root']).dependsOn,
      '//#wiki:check',
    );
    assert.isFalse(record(tasks['//#wiki:check']).cache);

    const nx = record(
      render({ ...on, taskRunner: 'nx' }).json('project.json').targets,
    );

    assert.include(record(nx['lint:check:root']).dependsOn, 'wiki:check');
  });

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
