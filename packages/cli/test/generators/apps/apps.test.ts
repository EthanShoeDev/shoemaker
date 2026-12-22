import { assert, describe, it } from '@effect/vitest';
import { Array } from 'effect';

import type { App, ShoemakerConfig } from '../../../src/config/schema.ts';
import { frontendGenerator } from '../../../src/generators/apps/frontend.ts';
import { appGenerators } from '../../../src/generators/apps/index.ts';
import { libraryGenerator } from '../../../src/generators/apps/library.ts';
import { lookup, record } from '../files.ts';
import {
  assertCatalogComplete,
  assertSourcesParse,
  contribute,
  sampleConfig,
} from './helpers.ts';

const allApps = (config: ShoemakerConfig) => {
  const contributions = Array.map(appGenerators, (generator) =>
    contribute(generator, config),
  );

  const files = Array.flatMap(contributions, (c) => c.files);

  return { files, contributions, ...lookup(files) };
};

const cases: ReadonlyArray<{ readonly app: App }> = [
  { app: { name: 'web', kind: 'tanstack-start' } },
  { app: { name: 'site', kind: 'effect-ui' } },
  { app: { name: 'site', kind: 'effect-ui', rendering: 'spa' } },
  { app: { name: 'mobile', kind: 'expo' } },
  { app: { name: 'native', kind: 'effect-ui-native' } },
  { app: { name: 'api', kind: 'effect-api' } },
  { app: { name: 'tool', kind: 'effect-cli' } },
];

describe.each(cases)('$app.kind app ($app.rendering)', ({ app }) => {
  const config = sampleConfig({ apps: [app] });
  const { files, contributions } = allApps(config);

  it('lists every dependency it uses in the catalog', () => {
    for (const { contribution } of contributions) {
      assertCatalogComplete(contribution);
    }
  });

  it.effect('emits TypeScript that parses', () => assertSourcesParse(files));
});

describe('library package', () => {
  const config = sampleConfig({
    packages: [{ name: 'core', kind: 'library' }],
  });

  const { contribution } = contribute(libraryGenerator, config);

  it('lists every dependency in the catalog', () => {
    assertCatalogComplete(contribution);
  });

  it.effect('emits TypeScript that parses', () =>
    assertSourcesParse(contribution.files ?? []),
  );
});

describe('kind specifics', () => {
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
      Array.some(files, (f) => f.path === 'apps/api/src/worker.ts');

    assert.isFalse(worker(plain.files));
    assert.isTrue(worker(cloudflare.files));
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

  it('denies the API and alchemy in the browser bundle', () => {
    const vite = served.text('apps/web/vite.config.ts');
    assert.include(vite, "behavior: 'error'");
    assert.include(
      vite,
      "specifiers: ['@sample/api/**', '@effect/platform-bun/**', '@effect/platform-node/**', 'alchemy/**', '@alchemy.run/**']",
    );
  });

  it('deploys the API inside the site, with no Worker of its own', () => {
    const paths = Array.map(served.files, (f) => f.path);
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

    const paths = Array.map(plain.files, (f) => f.path);
    assert.notInclude(paths, 'apps/web/src/api.runtime.ts');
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

  const { contribution } = contribute(frontendGenerator, config);

  const site = allApps(config);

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
