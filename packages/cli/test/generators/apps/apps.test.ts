import { assert, describe, it } from '@effect/vitest';
import {
  Array as Arr,
  Effect,
  pipe,
  Record as Rec,
  String as Str,
} from 'effect';

import type { App, ShoemakerConfig } from '../../../src/config/schema.ts';
import type { FileStrategy } from '../../../src/engine/types.ts';
import { vitestConfig } from '../../../src/generators/apps/common.ts';
import { frontendGenerator } from '../../../src/generators/apps/frontend.ts';
import { appGenerators } from '../../../src/generators/apps/index.ts';
import { libraryGenerator } from '../../../src/generators/apps/library.ts';
import { lookup, record, textOf } from '../files.ts';
import {
  assertCatalogComplete,
  assertSourcesParse,
  assertStrategies,
  contribute,
  sampleConfig,
} from './helpers.ts';

const allApps = (config: ShoemakerConfig) => {
  const contributions = Arr.map(appGenerators, (generator) =>
    contribute(generator, config),
  );
  const files = Arr.flatMap(contributions, (c) => c.files);
  return { files, contributions, ...lookup(files) };
};

const cases: ReadonlyArray<{
  readonly app: App;
  readonly files: ReadonlyArray<readonly [string, FileStrategy]>;
}> = [
  {
    app: { name: 'web', kind: 'tanstack-start' },
    files: [
      ['apps/web/package.json', 'json-merge'],
      ['apps/web/tsconfig.json', 'owned'],
      ['apps/web/vitest.config.ts', 'owned'],
      ['apps/web/vite.config.ts', 'owned'],
      ['apps/web/src/router.tsx', 'seed'],
      ['apps/web/src/routeTree.gen.ts', 'seed'],
      ['apps/web/src/routes/__root.tsx', 'seed'],
      ['apps/web/src/routes/index.tsx', 'seed'],
      ['apps/web/src/styles.css', 'seed'],
      ['apps/web/test/welcome.test.tsx', 'seed'],
      ['apps/web/README.md', 'seed'],
    ],
  },
  {
    app: { name: 'site', kind: 'foldkit' },
    files: [
      ['apps/site/package.json', 'json-merge'],
      ['apps/site/tsconfig.json', 'owned'],
      ['apps/site/vitest.config.ts', 'owned'],
      ['apps/site/vite.config.ts', 'owned'],
      ['apps/site/src/entry.ts', 'seed'],
      ['apps/site/src/entry.server.ts', 'seed'],
      ['apps/site/src/route.ts', 'seed'],
      ['apps/site/src/main.ts', 'seed'],
      ['apps/site/src/vitest-setup.ts', 'seed'],
      ['apps/site/src/story.test.ts', 'seed'],
      ['apps/site/src/scene.test.ts', 'seed'],
    ],
  },
  {
    app: { name: 'site', kind: 'foldkit', rendering: 'spa' },
    files: [
      ['apps/site/vite.config.ts', 'owned'],
      ['apps/site/index.html', 'seed'],
      ['apps/site/src/entry.ts', 'seed'],
      ['apps/site/src/main.ts', 'seed'],
      ['apps/site/src/story.test.ts', 'seed'],
      ['apps/site/src/scene.test.ts', 'seed'],
    ],
  },
  {
    app: { name: 'site', kind: 'effect-ui' },
    files: [
      ['apps/site/package.json', 'json-merge'],
      ['apps/site/tsconfig.json', 'owned'],
      ['apps/site/vitest.config.ts', 'owned'],
      ['apps/site/vite.config.ts', 'owned'],
      ['apps/site/src/server.d.ts', 'owned'],
      ['apps/site/index.html', 'seed'],
      ['apps/site/src/entry.client.ts', 'seed'],
      ['apps/site/src/entry.server.ts', 'seed'],
      ['apps/site/src/routes.ts', 'seed'],
      ['apps/site/src/App.ts', 'seed'],
      ['apps/site/src/App.story.test.ts', 'seed'],
      ['apps/site/src/App.scene.test.ts', 'seed'],
      ['apps/site/src/server.test.ts', 'seed'],
      ['apps/site/src/styles.css', 'seed'],
      ['apps/site/README.md', 'seed'],
    ],
  },
  {
    app: { name: 'site', kind: 'effect-ui', rendering: 'spa' },
    files: [
      ['apps/site/package.json', 'json-merge'],
      ['apps/site/tsconfig.json', 'owned'],
      ['apps/site/vitest.config.ts', 'owned'],
      ['apps/site/vite.config.ts', 'owned'],
      ['apps/site/index.html', 'seed'],
      ['apps/site/src/main.ts', 'seed'],
      ['apps/site/src/Counter.ts', 'seed'],
      ['apps/site/src/Counter.story.test.ts', 'seed'],
      ['apps/site/src/Counter.scene.test.ts', 'seed'],
      ['apps/site/src/styles.css', 'seed'],
      ['apps/site/README.md', 'seed'],
    ],
  },
  {
    app: { name: 'mobile', kind: 'expo' },
    files: [
      ['apps/mobile/package.json', 'json-merge'],
      ['apps/mobile/tsconfig.json', 'owned'],
      ['apps/mobile/vitest.config.mts', 'owned'],
      ['apps/mobile/metro.config.ts', 'owned'],
      ['apps/mobile/app.config.ts', 'seed'],
      ['apps/mobile/app/_layout.tsx', 'seed'],
      ['apps/mobile/app/index.tsx', 'seed'],
      ['apps/mobile/test/greeting.test.ts', 'seed'],
    ],
  },
  {
    app: { name: 'native', kind: 'effect-ui-native' },
    files: [
      ['apps/native/package.json', 'json-merge'],
      ['apps/native/tsconfig.json', 'owned'],
      ['apps/native/vitest.config.mts', 'owned'],
      ['apps/native/metro.config.ts', 'owned'],
      ['apps/native/app.config.ts', 'seed'],
      ['apps/native/src/main.ts', 'seed'],
      ['apps/native/src/routes.ts', 'seed'],
      ['apps/native/src/styles.ts', 'seed'],
      ['apps/native/src/App.ts', 'seed'],
      ['apps/native/src/Home.ts', 'seed'],
      ['apps/native/src/About.ts', 'seed'],
      ['apps/native/test/Home.story.test.ts', 'seed'],
      ['apps/native/test/Home.scene.test.ts', 'seed'],
      ['apps/native/README.md', 'seed'],
    ],
  },
  {
    app: { name: 'api', kind: 'effect-api' },
    files: [
      ['apps/api/package.json', 'json-merge'],
      ['apps/api/tsconfig.json', 'owned'],
      ['apps/api/vitest.config.ts', 'owned'],
      ['apps/api/tsdown.config.ts', 'owned'],
      ['apps/api/src/handlers.ts', 'seed'],
      ['apps/api/src/bin.ts', 'seed'],
      ['apps/api/test/api.test.ts', 'seed'],
      ['packages/api-contract/package.json', 'json-merge'],
      ['packages/api-contract/tsconfig.json', 'owned'],
      ['packages/api-contract/vitest.config.ts', 'owned'],
      ['packages/api-contract/src/index.ts', 'seed'],
      ['packages/api-contract/test/index.test.ts', 'seed'],
    ],
  },
  {
    app: { name: 'tool', kind: 'effect-cli' },
    files: [
      ['apps/tool/package.json', 'json-merge'],
      ['apps/tool/tsconfig.json', 'owned'],
      ['apps/tool/vitest.config.ts', 'owned'],
      ['apps/tool/tsdown.config.ts', 'owned'],
      ['apps/tool/src/cli.ts', 'seed'],
      ['apps/tool/src/bin.ts', 'seed'],
      ['apps/tool/test/cli.test.ts', 'seed'],
    ],
  },
];

describe.each(cases)(
  '$app.kind app ($app.rendering)',
  ({ app, files: expected }) => {
    const config = sampleConfig({ apps: [app] });
    const { files, contributions, byPath, text } = allApps(config);

    it('emits its files with their sync strategies', () => {
      assertStrategies(byPath, expected);
      // The Effect UI kinds list every file they emit.
      if (app.kind === 'effect-ui' || app.kind === 'effect-ui-native') {
        assert.sameMembers(
          Arr.map(files, (file) => file.path),
          Arr.map(expected, ([path]) => path),
        );
      }
      // An effect-api app also owns its contract package.
      assert.isTrue(
        Arr.every(
          files,
          (file) =>
            Str.startsWith(`apps/${app.name}/`)(file.path) ||
            (app.kind === 'effect-api' &&
              Str.startsWith(`packages/${app.name}-contract/`)(file.path)),
        ),
      );
    });

    it('lists every dependency it uses in the catalog', () => {
      for (const { contribution } of contributions) {
        assertCatalogComplete(contribution);
      }
    });

    it('configures vitest as a project named by its package.json', () => {
      const vitest = text(
        byPath.has(`apps/${app.name}/vitest.config.ts`)
          ? `apps/${app.name}/vitest.config.ts`
          : `apps/${app.name}/vitest.config.mts`,
      );
      assert.include(vitest, 'defineProject(');
      assert.notInclude(vitest, 'name:');
      // A vitest.config replaces vite.config; only Start merges it back in
      // (foldkit follows its upstream template, which does not).
      assert.strictEqual(
        Str.includes("import viteConfig from './vite.config.ts'")(vitest),
        app.kind === 'tanstack-start',
      );
    });

    it('leaves dev and build to the root task definitions', () => {
      const overridden = pipe(
        contributions,
        Arr.flatMap(({ contribution }) => contribution.tasks ?? []),
        Arr.filter((task) => task.name === 'dev' || task.name === 'build'),
      );
      assert.deepStrictEqual(overridden, []);
    });

    it.effect('emits TypeScript that parses', () => assertSourcesParse(files));
  },
);

describe('vitestConfig', () => {
  it('renders no plugins unless asked, and imports the ones asked for', () => {
    const plain = textOf(vitestConfig('apps/x'));
    assert.notInclude(plain, 'plugins');
    assert.isTrue(
      Str.startsWith("import { defineProject } from 'vitest/config';")(plain),
    );
    const withPlugin = textOf(
      vitestConfig('apps/x', {
        extension: 'mts',
        plugins: [
          {
            imports: "import { NativeVitest } from '@effect/ui-native/node';",
            call: 'NativeVitest.plugin()',
          },
        ],
      }),
    );
    assert.strictEqual(
      withPlugin,
      `import { NativeVitest } from '@effect/ui-native/node';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [NativeVitest.plugin()],
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
`,
    );
  });
});

describe('library package', () => {
  const config = sampleConfig({
    packages: [{ name: 'core', kind: 'library' }],
  });
  const { contribution, byPath, json } = contribute(libraryGenerator, config);

  it('emits a source-exporting package with a test', () => {
    assertStrategies(byPath, [
      ['packages/core/package.json', 'json-merge'],
      ['packages/core/tsconfig.json', 'owned'],
      ['packages/core/vitest.config.ts', 'owned'],
      ['packages/core/src/index.ts', 'seed'],
      ['packages/core/test/index.test.ts', 'seed'],
    ]);
    const manifest = json('packages/core/package.json');
    assert.deepStrictEqual(manifest.exports, {
      '.': './src/index.ts',
      './package.json': './package.json',
    });
    assert.strictEqual(manifest.type, 'module');
  });

  it('lists every dependency in the catalog', () => {
    assertCatalogComplete(contribution);
  });

  it.effect('emits TypeScript that parses', () =>
    assertSourcesParse(contribution.files ?? []),
  );
});

describe('kind specifics', () => {
  it('effect-api reads PORT through Effect Config', () => {
    const config = sampleConfig({
      apps: [{ name: 'api', kind: 'effect-api' }],
    });
    const { contributions, text, json } = allApps(config);
    const env = Arr.flatMap(
      contributions,
      ({ contribution }) => contribution.env ?? [],
    );
    assert.deepInclude(env[0], { key: 'PORT' });
    assert.include(text('apps/api/src/bin.ts'), "Config.Port('PORT')");
    const manifest = json('apps/api/package.json');
    assert.isUndefined(record(manifest.dependencies)['@sample/env']);
  });

  it('effect-api runs dev under alchemy-shell pointing at the root stack', () => {
    const apps: ReadonlyArray<App> = [{ name: 'api', kind: 'effect-api' }];
    const infisical = allApps(
      sampleConfig({
        apps,
        secrets: 'infisical',
        infra: { kind: 'alchemy', deploy: 'aws', state: 'aws' },
      }),
    ).json('apps/api/package.json');
    assert.strictEqual(
      record(infisical.scripts).dev,
      'alchemy-shell -c ../../alchemy.run.ts -- bun --watch src/bin.ts',
    );
    assert.isUndefined(infisical.varlock);

    const profiled = allApps(
      sampleConfig({
        apps,
        secrets: 'infisical',
        infra: {
          kind: 'alchemy',
          deploy: 'aws',
          state: 'aws',
          profile: 'work',
        },
      }),
    ).json('apps/api/package.json');
    assert.strictEqual(
      record(profiled.scripts).dev,
      'alchemy-shell --profile work -c ../../alchemy.run.ts -- bun --watch src/bin.ts',
    );

    const plain = allApps(sampleConfig({ apps, secrets: 'none' })).json(
      'apps/api/package.json',
    );
    assert.strictEqual(record(plain.scripts).dev, 'bun --watch src/bin.ts');
  });

  it('typechecks every folder of a package but its build output', () => {
    const { json } = allApps(
      sampleConfig({
        apps: [
          { name: 'api', kind: 'effect-api' },
          { name: 'web', kind: 'tanstack-start' },
          { name: 'site', kind: 'foldkit' },
          { name: 'tool', kind: 'effect-cli' },
        ],
      }),
    );
    for (const path of [
      'apps/api/tsconfig.json',
      'apps/web/tsconfig.json',
      'apps/site/tsconfig.json',
      'apps/tool/tsconfig.json',
      'packages/api-contract/tsconfig.json',
    ]) {
      assert.deepStrictEqual(json(path).include, ['**/*'], path);
      assert.include(json(path).exclude, 'dist', path);
    }
  });

  it('effect-api keeps its HttpApi in a contract package clients share', () => {
    const { text, json } = allApps(
      sampleConfig({ apps: [{ name: 'api', kind: 'effect-api' }] }),
    );
    const contract = json('packages/api-contract/package.json');
    assert.strictEqual(contract.name, '@sample/api-contract');
    assert.deepStrictEqual(Rec.keys(record(contract.dependencies)), ['effect']);
    assert.include(
      text('packages/api-contract/src/index.ts'),
      "export class Api extends HttpApi.make('api')",
    );
    const api = json('apps/api/package.json');
    assert.strictEqual(
      record(api.dependencies)['@sample/api-contract'],
      'workspace:*',
    );
    assert.include(
      text('apps/api/src/handlers.ts'),
      "import { Api } from '@sample/api-contract';",
    );
  });

  it('effect-api only ships a Worker entry when Cloudflare deploys it', () => {
    const apps: ReadonlyArray<App> = [{ name: 'api', kind: 'effect-api' }];
    const plain = allApps(sampleConfig({ apps }));
    const cloudflare = allApps(
      sampleConfig({
        apps,
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    );
    const worker = (files: typeof plain.files) =>
      Arr.some(files, (f) => f.path === 'apps/api/src/worker.ts');
    assert.isFalse(worker(plain.files));
    assert.isTrue(worker(cloudflare.files));
  });

  it('effect-cli exposes a bin', () => {
    const { json } = allApps(
      sampleConfig({ apps: [{ name: 'tool', kind: 'effect-cli' }] }),
    );
    const manifest = json('apps/tool/package.json');
    assert.deepStrictEqual(manifest.bin, { tool: './src/bin.ts' });
  });

  it('expo is CommonJS and extends Expo’s tsconfig', () => {
    const { text, json } = allApps(
      sampleConfig({ apps: [{ name: 'mobile', kind: 'expo' }] }),
    );
    const manifest = json('apps/mobile/package.json');
    assert.isUndefined(manifest.type);
    assert.strictEqual(manifest.main, 'expo-router/entry');
    const tsconfig = json('apps/mobile/tsconfig.json');
    assert.strictEqual(tsconfig.extends, 'expo/tsconfig.base');
    assert.notProperty(
      record(manifest.devDependencies),
      'shoemaker-typescript-config',
    );
    // ESM config in a CommonJS package: `.mts`, and typechecked.
    assert.include(text('apps/mobile/vitest.config.mts'), 'vitest/config');
    assert.include(tsconfig.include, '**/*.mts');
    assert.include(tsconfig.exclude, 'android');
  });

  it('expo depends on what its app.config.ts turns on', () => {
    const { text, json } = allApps(
      sampleConfig({ apps: [{ name: 'mobile', kind: 'expo' }] }),
    );
    const manifest = json('apps/mobile/package.json');
    assert.property(record(manifest.dependencies), 'expo-system-ui');
    assert.include(
      text('apps/mobile/app.config.ts'),
      'updates: { enabled: false }',
    );
  });

  it('foldkit imports its stylesheet from the entry module', () => {
    const { text } = allApps(
      sampleConfig({
        apps: [{ name: 'site', kind: 'foldkit', rendering: 'spa' }],
      }),
    );
    assert.include(text('apps/site/src/entry.ts'), "import './styles.css';");
    assert.notInclude(text('apps/site/index.html'), 'styles.css');
  });

  it('foldkit prerenders by default, with no index.html', () => {
    const { byPath, text, json } = allApps(
      sampleConfig({ apps: [{ name: 'site', kind: 'foldkit' }] }),
    );
    assert.isFalse(byPath.has('apps/site/index.html'));
    const vite = text('apps/site/vite.config.ts');
    assert.include(vite, "serverEntry: '/src/entry.server.ts'");
    assert.include(vite, 'build: { prerender: true }');
    assert.include(text('apps/site/src/entry.ts'), 'Runtime.hydrate(');
    assert.include(text('apps/site/src/entry.server.ts'), 'prerenderPaths');
    assert.strictEqual(
      record(json('apps/site/package.json').scripts).start,
      'vite preview --outDir dist/client',
    );
  });

  it("foldkit prerenders on the site's domain when it has one", () => {
    const { text } = allApps(
      sampleConfig({
        apps: [{ name: 'site', kind: 'foldkit', domain: 'example.com' }],
      }),
    );
    assert.include(
      text('apps/site/vite.config.ts'),
      "prerender: { origin: 'https://example.com' }",
    );
  });

  it('effect-ui imports its stylesheet from the client entry', () => {
    for (const [rendering, entry] of [
      ['ssr', 'entry.client.ts'],
      ['spa', 'main.ts'],
    ] as const) {
      const { text } = allApps(
        sampleConfig({
          apps: [{ name: 'site', kind: 'effect-ui', rendering }],
        }),
      );
      assert.include(text(`apps/site/src/${entry}`), "import './styles.css';");
      assert.notInclude(text('apps/site/index.html'), 'styles.css');
    }
  });

  it('effect-ui renders on the server by default, with a handler build', () => {
    const { text, json, contributions } = allApps(
      sampleConfig({ apps: [{ name: 'site', kind: 'effect-ui' }] }),
    );
    const vite = text('apps/site/vite.config.ts');
    assert.include(vite, "entry: '/src/entry.server.ts'");
    assert.include(vite, "serverOutDir: 'dist/server'");
    assert.include(vite, "build: { outDir: 'dist/client' }");
    assert.include(vite, 'DevToolsVite.plugin()');
    assert.notInclude(vite, 'origin');
    assert.include(text('apps/site/index.html'), '<!--app-html-->');
    assert.include(
      text('apps/site/src/entry.client.ts'),
      'HtmlHydrate.hydrate(',
    );
    assert.include(
      text('apps/site/src/entry.server.ts'),
      'export const prerender',
    );
    const manifest = json('apps/site/package.json');
    assert.deepStrictEqual(record(manifest.imports)['#server'], {
      types: './src/server.d.ts',
      default: './dist/server/index.js',
    });
    assert.include(
      record(json('apps/site/tsconfig.json').compilerOptions).types,
      'effect/ui/html/HtmlServerViteDocument',
    );
    // The handler test reads the build.
    const tests = pipe(
      contributions,
      Arr.flatMap(({ contribution }) => contribution.tasks ?? []),
      Arr.filter((task) => task.name === 'test'),
    );
    assert.deepStrictEqual(
      Arr.map(tests, (task) => [task.package, task.dependsOn]),
      [['@sample/site', ['build']]],
    );
  });

  it("effect-ui prerenders on the site's domain when it has one", () => {
    const { text } = allApps(
      sampleConfig({
        apps: [{ name: 'site', kind: 'effect-ui', domain: 'example.com' }],
      }),
    );
    assert.include(
      text('apps/site/vite.config.ts'),
      "origin: 'https://example.com'",
    );
  });

  it('an effect-ui SPA renders only in the browser', () => {
    const { text, json, contributions } = allApps(
      sampleConfig({
        apps: [{ name: 'site', kind: 'effect-ui', rendering: 'spa' }],
      }),
    );
    const vite = text('apps/site/vite.config.ts');
    assert.notInclude(vite, 'HtmlServerVite');
    assert.notInclude(vite, 'outDir');
    assert.include(text('apps/site/index.html'), '<div id="root"></div>');
    assert.include(text('apps/site/src/main.ts'), 'BrowserHost.mount(');
    assert.notProperty(json('apps/site/package.json'), 'imports');
    assert.deepStrictEqual(
      Arr.flatMap(
        contributions,
        ({ contribution }) => contribution.tasks ?? [],
      ),
      [],
    );
  });

  it('effect-ui takes Effect UI from effect, and never a snapshot', () => {
    const { json, text } = allApps(
      sampleConfig({ apps: [{ name: 'site', kind: 'effect-ui' }] }),
    );
    const manifest = json('apps/site/package.json');
    assert.property(record(manifest.dependencies), 'effect');
    assert.notProperty(record(manifest.dependencies), '@effect/ui');
    assert.include(
      text('apps/site/src/entry.server.ts'),
      "'virtual:effect/ui/document'",
    );
    assert.property(record(manifest.devDependencies), '@effect/ui-devtools');
    assert.notProperty(record(manifest.dependencies), '@effect/ui-kit');
    assert.notProperty(record(manifest.devDependencies), '@effect/ui-kit');
  });

  it('effect-ui-native mounts through Effect UI, with no React of its own', () => {
    const { text, json } = allApps(
      sampleConfig({ apps: [{ name: 'mobile', kind: 'effect-ui-native' }] }),
    );
    const manifest = json('apps/mobile/package.json');
    assert.strictEqual(manifest.main, 'src/main.ts');
    assert.notProperty(manifest, 'type');
    assert.deepInclude(record(manifest.scripts), {
      dev: 'expo start --dev-client',
      ios: 'expo run:ios',
      android: 'expo run:android',
    });
    const main = text('apps/mobile/src/main.ts');
    assert.include(main, 'NativeApp.register(');
    assert.include(main, "prefixes: ['mobile://']");
    assert.include(text('apps/mobile/app.config.ts'), "scheme: 'mobile'");
    assert.include(
      text('apps/mobile/metro.config.ts'),
      'NativeMetro.withEffectUi(',
    );
    assert.include(
      text('apps/mobile/vitest.config.mts'),
      'plugins: [NativeVitest.plugin()]',
    );
    for (const file of [
      'main.ts',
      'routes.ts',
      'styles.ts',
      'App.ts',
      'Home.ts',
      'About.ts',
    ]) {
      assert.notMatch(
        text(`apps/mobile/src/${file}`),
        /from ['"]react['"]/u,
        file,
      );
    }
    // No Tailwind and no theme: native styles are plain objects.
    assert.notProperty(record(manifest.dependencies), '@sample/theme');
    assert.notProperty(record(manifest.devDependencies), 'tailwindcss');
  });

  it('an effect-api Worker alone has no Bun server, build or port', () => {
    const { byPath, json, contributions } = allApps(
      sampleConfig({
        apps: [{ name: 'api', kind: 'effect-api', runtime: 'worker' }],
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    );
    assert.isTrue(byPath.has('apps/api/src/worker.ts'));
    assert.isFalse(byPath.has('apps/api/src/bin.ts'));
    assert.isFalse(byPath.has('apps/api/tsdown.config.ts'));
    const pkg = json('apps/api/package.json');
    assert.deepStrictEqual(record(pkg.scripts), {});
    assert.isUndefined(record(pkg.dependencies)['@effect/platform-bun']);
    assert.isUndefined(record(pkg.devDependencies).tsdown);
    assert.strictEqual(
      record(pkg.dependencies)['@alchemy.run/cloudflare'],
      'catalog:',
    );
    for (const { contribution } of contributions) {
      assert.deepStrictEqual(contribution.env ?? [], []);
      assert.deepStrictEqual(contribution.tasks ?? [], []);
    }
  });

  it('an effect-api Bun server on Cloudflare is no Worker', () => {
    const { byPath, json } = allApps(
      sampleConfig({
        apps: [{ name: 'api', kind: 'effect-api', runtime: 'bun' }],
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    );
    assert.isTrue(byPath.has('apps/api/src/bin.ts'));
    assert.isFalse(byPath.has('apps/api/src/worker.ts'));
    const pkg = json('apps/api/package.json');
    assert.isUndefined(record(pkg.exports)['./worker']);
    assert.isUndefined(record(pkg.dependencies).alchemy);
  });

  it('tanstack-start denies server platforms in the browser bundle', () => {
    const vite = allApps(
      sampleConfig({ apps: [{ name: 'web', kind: 'tanstack-start' }] }),
    ).text('apps/web/vite.config.ts');
    assert.include(vite, "behavior: 'error'");
    assert.include(
      vite,
      "specifiers: ['@effect/platform-bun/**', '@effect/platform-node/**']",
    );
  });

  it('tanstack-start wraps dev in alchemy-shell only off Cloudflare and uses no varlock plugin', () => {
    const apps: ReadonlyArray<App> = [{ name: 'web', kind: 'tanstack-start' }];
    const offCloudflare = allApps(
      sampleConfig({
        apps,
        secrets: 'infisical',
        infra: { kind: 'alchemy', deploy: 'aws', state: 'aws' },
      }),
    );
    assert.notInclude(offCloudflare.text('apps/web/vite.config.ts'), 'varlock');
    assert.strictEqual(
      record(offCloudflare.json('apps/web/package.json').scripts).dev,
      'alchemy-shell -c ../../alchemy.run.ts -- vite dev',
    );
    const onCloudflare = allApps(
      sampleConfig({
        apps,
        secrets: 'infisical',
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' },
      }),
    );
    assert.notInclude(onCloudflare.text('apps/web/vite.config.ts'), 'varlock');
    assert.strictEqual(
      record(onCloudflare.json('apps/web/package.json').scripts).dev,
      'vite dev',
    );
  });

  it.effect('every kind together still parses', () =>
    Effect.suspend(() => {
      const config = sampleConfig({
        apps: Arr.map(cases, ({ app }) => app),
        packages: [{ name: 'core', kind: 'library' }],
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      });
      return assertSourcesParse(allApps(config).files);
    }),
  );
});

describe('tanstack-start serving an effect-api app', () => {
  const apps: ReadonlyArray<App> = [
    { name: 'web', kind: 'tanstack-start', api: 'api' },
    { name: 'api', kind: 'effect-api' },
  ];
  const served = allApps(
    sampleConfig({
      apps,
      infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
    }),
  );

  it('mounts the API at /api and calls it through one client', () => {
    const paths = Arr.map(served.files, (f) => f.path);
    assert.includeMembers(paths, [
      'apps/web/src/api.server.ts',
      'apps/web/src/api-client.ts',
      'apps/web/src/routes/api.$.ts',
      'apps/web/test/api-client.test.ts',
    ]);
    assert.include(
      served.text('apps/web/src/routes/api.$.ts'),
      "createFileRoute('/api/$')",
    );
    assert.include(
      served.text('apps/web/src/routeTree.gen.ts'),
      "'/api/$': typeof ApiSplatRoute",
    );
    assert.include(
      served.text('packages/api-contract/src/index.ts'),
      ".prefix('/api')",
    );
  });

  it('picks the transport at the compiler boundary', () => {
    const client = served.text('apps/web/src/api-client.ts');
    assert.include(client, 'createIsomorphicFn()');
    assert.include(client, "from './api.server.ts'");
    assert.include(client, "import { Api } from '@sample/api-contract';");
    assert.include(served.text('apps/web/src/routes/index.tsx'), 'callApi(');
  });

  it('denies the API and alchemy in the browser bundle', () => {
    const vite = served.text('apps/web/vite.config.ts');
    assert.include(vite, "behavior: 'error'");
    assert.include(
      vite,
      "specifiers: ['@sample/api/**', '@effect/platform-bun/**', '@effect/platform-node/**', 'alchemy/**', '@alchemy.run/**']",
    );
  });

  it('depends on the contract, and on the API package for its handlers', () => {
    const web = served.json('apps/web/package.json');
    assert.strictEqual(record(web.dependencies)['@sample/api'], 'workspace:*');
    assert.strictEqual(
      record(web.dependencies)['@sample/api-contract'],
      'workspace:*',
    );
    const api = served.json('apps/api/package.json');
    assert.strictEqual(record(api.exports)['./handlers'], './src/handlers.ts');
  });

  it('deploys the API inside the site, with no Worker of its own', () => {
    const paths = Arr.map(served.files, (f) => f.path);
    assert.notInclude(paths, 'apps/api/src/worker.ts');
    const api = served.json('apps/api/package.json');
    assert.notProperty(record(api.dependencies), '@alchemy.run/cloudflare');
  });

  it('leaves a site without `api` unchanged', () => {
    const plain = allApps(
      sampleConfig({
        apps: [
          { name: 'web', kind: 'tanstack-start' },
          { name: 'api', kind: 'effect-api' },
        ],
      }),
    );
    const paths = Arr.map(plain.files, (f) => f.path);
    assert.notInclude(paths, 'apps/web/src/api-client.ts');
    assert.notInclude(
      plain.text('packages/api-contract/src/index.ts'),
      'prefix',
    );
    assert.notInclude(plain.text('apps/web/vite.config.ts'), '@sample/api');
  });

  it.effect('emits TypeScript that parses', () =>
    assertSourcesParse(served.files),
  );
});

describe('frontend package', () => {
  const apps: ReadonlyArray<App> = [
    { name: 'web', kind: 'tanstack-start', api: 'api' },
    { name: 'api', kind: 'effect-api' },
  ];
  const config = sampleConfig({
    apps,
    packages: [{ name: 'frontend', kind: 'frontend', api: 'api' }],
  });
  const { contribution, byPath, text, json } = contribute(
    frontendGenerator,
    config,
  );
  const site = allApps(config);

  it('emits atoms over the contract, with a test', () => {
    assertStrategies(byPath, [
      ['packages/frontend/package.json', 'json-merge'],
      ['packages/frontend/tsconfig.json', 'owned'],
      ['packages/frontend/vitest.config.ts', 'owned'],
      ['packages/frontend/src/api-client.ts', 'seed'],
      ['packages/frontend/src/greetings.ts', 'seed'],
      ['packages/frontend/test/greetings.test.ts', 'seed'],
      ['packages/frontend/README.md', 'seed'],
    ]);
    assert.include(
      text('packages/frontend/src/api-client.ts'),
      "import { Api } from '@sample/api-contract';",
    );
  });

  it('exports each module by path and imports no React', () => {
    const manifest = json('packages/frontend/package.json');
    assert.deepStrictEqual(manifest.exports, {
      './*': './src/*.ts',
      './package.json': './package.json',
    });
    const deps = record(manifest.dependencies);
    assert.strictEqual(deps['@sample/api-contract'], 'workspace:*');
    assert.notProperty(deps, 'react');
    assert.notProperty(record(manifest.devDependencies), 'bun-types');
  });

  it('wires the site through raf-effect-atom instead of callApi', () => {
    const paths = Arr.map(site.files, (f) => f.path);
    assert.includeMembers(paths, [
      'apps/web/src/api-transport.ts',
      'apps/web/test/api-transport.test.ts',
    ]);
    assert.notInclude(paths, 'apps/web/src/api-client.ts');
    assert.include(
      site.text('apps/web/src/router.tsx'),
      'withApiTransport(pageApiTransport())',
    );
    assert.include(
      site.text('apps/web/src/routes/__root.tsx'),
      "<WaterfallDetection mode='throw'>",
    );
    const index = site.text('apps/web/src/routes/index.tsx');
    assert.include(index, "context.atoms.ensure(greeting, 'world')");
    assert.include(index, "from '@sample/frontend/greetings'");
  });

  it('depends on the frontend package instead of the contract', () => {
    const web = site.json('apps/web/package.json');
    const deps = record(web.dependencies);
    assert.strictEqual(deps['@sample/frontend'], 'workspace:*');
    assert.strictEqual(deps['@sample/api'], 'workspace:*');
    assert.notProperty(deps, '@sample/api-contract');
    assert.strictEqual(deps['raf-effect-atom'], 'catalog:');
  });

  it('lists every dependency in the catalog', () => {
    assertCatalogComplete(contribution);
    for (const { contribution: app } of site.contributions) {
      assertCatalogComplete(app);
    }
  });

  it.effect('emits TypeScript that parses', () =>
    assertSourcesParse([...(contribution.files ?? []), ...site.files]),
  );
});
