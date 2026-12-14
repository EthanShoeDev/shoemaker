import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Option, Order, Schema, String } from 'effect';

import { inferConfig } from '../../src/adopt/infer.ts';
import { ShoemakerConfig, defaultConfig } from '../../src/config/schema.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';
import { compactJsonFiles } from '../checks/helpers.ts';

const repo = Effect.map(
  compactJsonFiles({
    'package.json': {
      name: '@listening/monorepo',
      description: 'Listen to anything',
      workspaces: { packages: ['apps/*', 'packages/*', 'packages/config/*'] },
    },
    'apps/web/package.json': {
      name: '@listening/web',
      dependencies: { '@tanstack/react-start': 'catalog:' },
    },
    'apps/blog/package.json': {
      name: '@listening/blog',
      dependencies: { astro: 'catalog:' },
    },
    'apps/mobile/package.json': {
      name: '@listening/mobile',
      dependencies: { expo: 'catalog:' },
    },
    'apps/api/package.json': {
      name: '@listening/api',
      dependencies: { effect: 'catalog:', '@effect/platform-bun': 'catalog:' },
    },
    'apps/tool/package.json': {
      name: '@listening/tool',
      bin: { tool: './src/bin.ts' },
      dependencies: { effect: 'catalog:' },
    },
    'apps/docs/package.json': {
      name: '@listening/docs',
      dependencies: { '@effect/ui': 'catalog:', effect: 'catalog:' },
    },
    'apps/pocket/package.json': {
      name: '@listening/pocket',
      dependencies: {
        '@effect/ui': 'catalog:',
        '@effect/ui-native': 'catalog:',
        expo: 'catalog:',
      },
    },
    'apps/desktop/package.json': {
      name: '@listening/desktop',
      dependencies: { electron: '^1' },
    },
    'packages/domain/package.json': {
      name: '@listening/domain',
      exports: { '.': './src/index.ts' },
    },
    'packages/env/package.json': {
      name: '@listening/env',
      exports: { '.': './src/index.ts' },
    },
    'packages/oxlint-plugins/package.json': {
      name: '@listening/oxlint-plugins',
      exports: { '.': './src/index.ts' },
    },
    'packages/config/typescript-config/package.json': {
      name: '@listening/typescript-config',
      exports: { '.': './x.json' },
    },
    'packages/no-src/package.json': {
      name: '@listening/no-src',
      exports: { '.': './index.js' },
    },
  }),
  (manifests) => ({
    ...manifests,
    'apps/api/src/main.ts':
      "import { HttpApiBuilder } from 'effect/http-api';\n",
    'apps/tool/src/bin.ts': "import { Command } from 'effect/cli';\n",
    'packages/domain/src/index.ts': 'export {};\n',
    'packages/env/src/index.ts': '',
    'packages/oxlint-plugins/src/index.ts': '',
    'turbo.jsonc': '{}',
    'alchemy.run.ts':
      "import * as Cloudflare from 'alchemy/Cloudflare';\nimport * as Infisical from '@alchemy.run/infisical';\nexport default Stack('x', { state: Cloudflare.state(), secrets: [Infisical.Secrets({ project: 'p', environment: 'dev' })] });\n",
    'packages/infra/src/aws.ts': "import * as AWS from 'alchemy/AWS';\n",
    '.github/workflows/ci.yml': '',
    '.changeset/config.json': '{}',
    'AGENTS.md': '',
  }),
);

describe('inferConfig', () => {
  it.effect('infers name, scope, apps, libraries and repo features', () =>
    Effect.gen(function* () {
      const files = yield* repo;
      const config = yield* inferConfig(
        makeMemoryRepo(files, '/home/me/listening-astro'),
      );
      yield* Schema.decodeEffect(ShoemakerConfig)(config);
      assert.strictEqual(config.name, 'listening');
      assert.strictEqual(config.scope, 'listening');
      assert.strictEqual(config.description, 'Listen to anything');
      assert.deepStrictEqual(
        Array.sort(
          Array.map(config.apps, (app) => `${app.name}:${app.kind}`),
          Order.String,
        ),
        // The Astro blog is no kind shoemaker generates, so it is left out.
        [
          'api:effect-api',
          'docs:effect-ui',
          'mobile:expo',
          'pocket:effect-ui-native',
          'tool:effect-cli',
          'web:tanstack-start',
        ],
      );
      assert.deepStrictEqual(config.packages, [
        { name: 'domain', kind: 'library' },
      ]);
      assert.strictEqual(config.taskRunner, 'turbo');
      assert.strictEqual(config.secrets, 'infisical');
      assert.deepStrictEqual(config.infra, {
        kind: 'alchemy',
        deploy: 'cloudflare',
        state: 'cloudflare',
      });
      assert.strictEqual(config.ci, 'github');
      assert.deepStrictEqual(config.features, {
        changesets: true,
        agents: true,
        vscode: false,
        openspec: false,
      });
      assert.deepStrictEqual(config.nixPackages, []);
    }),
  );

  it.effect('keeps how each app renders and runs on disk', () =>
    Effect.gen(function* () {
      const files = yield* repo;
      const appOf = (config: ShoemakerConfig, name: string) =>
        Array.findFirst(config.apps, (app) => app.name === name);
      const spa = yield* inferConfig(makeMemoryRepo(files));
      assert.deepStrictEqual(Option.getOrUndefined(appOf(spa, 'docs')), {
        name: 'docs',
        kind: 'effect-ui',
        rendering: 'spa',
      });
      // ui-native wins over the expo dependency every native app has.
      assert.deepStrictEqual(Option.getOrUndefined(appOf(spa, 'pocket')), {
        name: 'pocket',
        kind: 'effect-ui-native',
      });
      const rendered = yield* inferConfig(
        makeMemoryRepo({
          ...files,
          'apps/docs/src/entry.server.ts': 'export {};\n',
          'apps/api/src/worker.ts': 'export {};\n',
        }),
      );
      yield* Schema.decodeEffect(ShoemakerConfig)(rendered);
      assert.deepStrictEqual(Option.getOrUndefined(appOf(rendered, 'docs')), {
        name: 'docs',
        kind: 'effect-ui',
      });
      assert.deepStrictEqual(Option.getOrUndefined(appOf(rendered, 'api')), {
        name: 'api',
        kind: 'effect-api',
        runtime: 'worker',
      });
    }),
  );

  it.effect(
    'infers infisical from infra/infisical.ts and none without Infisical.Secrets',
    () =>
      Effect.gen(function* () {
        const manifests = yield* compactJsonFiles({
          'package.json': { name: 'My_Project', workspaces: ['apps/*'] },
          'apps/web/package.json': { name: '@mp/web' },
        });
        const noAlchemy = yield* inferConfig(
          makeMemoryRepo({
            ...manifests,
            'nx.json': '{}',
            'apps/web/secretspec.toml': '',
            '.vscode/settings.json': '{}',
          }),
        );
        assert.strictEqual(noAlchemy.name, 'my-project');
        assert.strictEqual(noAlchemy.scope, 'mp');
        assert.strictEqual(noAlchemy.taskRunner, 'nx');
        assert.strictEqual(noAlchemy.secrets, 'none');
        assert.deepStrictEqual(noAlchemy.infra, { kind: 'none' });
        assert.strictEqual(noAlchemy.ci, 'none');
        assert.isTrue(noAlchemy.features.vscode);

        const fromModule = yield* inferConfig(
          makeMemoryRepo({
            ...manifests,
            'alchemy.run.ts':
              "import * as Cloudflare from '@alchemy.run/cloudflare';\nexport default Alchemy.Stack('x', { state: Cloudflare.state() });\n",
            'infra/infisical.ts':
              "import * as Infisical from '@alchemy.run/infisical';\nexport const stageSecrets = () => [Infisical.Secrets({ project: 'p', environment: 'dev' })];\n",
          }),
        );
        yield* Schema.decodeEffect(ShoemakerConfig)(fromModule);
        assert.strictEqual(fromModule.secrets, 'infisical');

        // A repo that deploys nothing keeps local state and its secrets.
        const secretsOnly = yield* inferConfig(
          makeMemoryRepo({
            ...manifests,
            'alchemy.run.ts':
              "import * as Alchemy from 'alchemy';\nexport default Alchemy.Stack('x', { providers: Layer.empty, secrets: stageSecrets });\n",
            'infra/infisical.ts':
              "import * as Infisical from '@alchemy.run/infisical';\nexport const stageSecrets = () => [Infisical.Secrets({ project: 'p', environment: 'dev' })];\n",
          }),
        );
        yield* Schema.decodeEffect(ShoemakerConfig)(secretsOnly);
        assert.include(secretsOnly.infra, {
          kind: 'alchemy',
          deploy: 'none',
          state: 'local',
        });
        assert.strictEqual(secretsOnly.secrets, 'infisical');
      }),
  );

  it.effect('infers Postgres state from postgresState', () =>
    Effect.gen(function* () {
      const manifests = yield* compactJsonFiles({
        'package.json': { name: 'pg-state' },
      });
      const config = yield* inferConfig(
        makeMemoryRepo({
          ...manifests,
          'alchemy.run.ts':
            "import { postgresState } from '@alchemy.run/sql/PostgresState';\nexport default Alchemy.Stack('x', { state: postgresState({ url: Config.Redacted('STATE_DATABASE_URL') }), secrets: stageSecrets });\n",
          'infra/infisical.ts':
            "import * as Infisical from '@alchemy.run/infisical';\nexport const stageSecrets = () => [Infisical.Secrets({ project: 'p', environment: 'dev' })];\n",
        }),
      );
      yield* Schema.decodeEffect(ShoemakerConfig)(config);
      assert.include(config.infra, { kind: 'alchemy', state: 'postgres' });
      assert.strictEqual(config.secrets, 'infisical');
    }),
  );

  it.effect(
    'drops the CI deploy of Postgres state without Infisical, which CI needs',
    () =>
      Effect.gen(function* () {
        const manifests = yield* compactJsonFiles({
          'package.json': { name: 'pg-plain' },
        });
        const config = yield* inferConfig(
          makeMemoryRepo({
            ...manifests,
            'alchemy.run.ts':
              "import * as Cloudflare from '@alchemy.run/cloudflare';\nimport { postgresState } from '@alchemy.run/sql/PostgresState';\nexport default Alchemy.Stack('x', { providers: Cloudflare.providers(), state: postgresState({ url: Config.Redacted('STATE_DATABASE_URL') }) });\n",
            'infra/github.run.ts':
              "const owner = 'acme';\nconst repository = 'pg-plain';\n",
          }),
        );
        yield* Schema.decodeEffect(ShoemakerConfig)(config);
        assert.strictEqual(config.secrets, 'none');
        assert.deepStrictEqual(config.infra, {
          kind: 'alchemy',
          deploy: 'cloudflare',
          state: 'postgres',
        });
      }),
  );

  it.effect('lists the GitHub provider, which deploys nothing', () =>
    Effect.gen(function* () {
      const manifests = yield* compactJsonFiles({
        'package.json': { name: 'gh-only' },
      });
      const config = yield* inferConfig(
        makeMemoryRepo({
          ...manifests,
          'alchemy.run.ts':
            "import * as GitHub from '@alchemy.run/github';\nexport default Alchemy.Stack('x', { providers: GitHub.providers() });\n",
        }),
      );
      yield* Schema.decodeEffect(ShoemakerConfig)(config);
      assert.deepStrictEqual(config.infra, {
        kind: 'alchemy',
        deploy: 'none',
        state: 'local',
        providers: ['github'],
      });
    }),
  );

  it.effect(
    'reads a CI deploy from infra/github.run.ts and the deploy workflow',
    () =>
      Effect.gen(function* () {
        const manifests = yield* compactJsonFiles({
          'package.json': { name: 'deployed' },
        });
        const stack =
          "import * as Cloudflare from '@alchemy.run/cloudflare';\nexport default Alchemy.Stack('x', { providers: Cloudflare.providers(), state: Cloudflare.state() });\n";
        const files = {
          ...manifests,
          'alchemy.run.ts': stack,
          'infra/github.run.ts':
            "const owner = 'EthanShoeDev';\nconst repository = 'deployed';\n",
          '.github/workflows/deploy.yml': 'on:\n  workflow_run:\n',
        };
        const config = yield* inferConfig(makeMemoryRepo(files));
        yield* Schema.decodeEffect(ShoemakerConfig)(config);
        assert.deepStrictEqual(
          config.infra.kind === 'alchemy' ? config.infra.ci : undefined,
          { repository: 'EthanShoeDev/deployed', previews: false },
        );
        const { 'infra/github.run.ts': credentials, ...rest } = files;
        const gitea = yield* inferConfig(
          makeMemoryRepo({ ...rest, 'infra/gitea.run.ts': credentials }),
        );
        yield* Schema.decodeEffect(ShoemakerConfig)(gitea);
        assert.deepStrictEqual(
          gitea.infra.kind === 'alchemy' ? gitea.infra.ci : undefined,
          { forge: 'gitea', repository: 'EthanShoeDev/deployed' },
        );
        const local = yield* inferConfig(
          makeMemoryRepo({
            ...files,
            'alchemy.run.ts': String.replace(
              'Cloudflare.state()',
              'local',
            )(stack),
          }),
        );
        assert.isUndefined(
          local.infra.kind === 'alchemy' ? local.infra.ci : undefined,
        );
      }),
  );

  it.effect('sees a site that serves an effect-api app at /api', () =>
    Effect.gen(function* () {
      const manifests = yield* compactJsonFiles({
        'package.json': { name: 'shop', workspaces: ['apps/*'] },
        'apps/web/package.json': {
          name: '@shop/web',
          dependencies: {
            '@shop/api': 'workspace:*',
            '@tanstack/react-start': 'catalog:',
          },
        },
        'apps/api/package.json': {
          name: '@shop/api',
          dependencies: {
            '@effect/platform-bun': 'catalog:',
            effect: 'catalog:',
          },
        },
      });
      const config = yield* inferConfig(
        makeMemoryRepo({
          ...manifests,
          'apps/web/src/routes/api.$.ts': '',
          'apps/api/src/handlers.ts': 'HttpApiBuilder.group(Api)',
        }),
      );
      yield* Schema.decodeEffect(ShoemakerConfig)(config);
      assert.deepStrictEqual(config.apps, [
        { name: 'api', kind: 'effect-api' },
        { name: 'web', kind: 'tanstack-start', api: 'api' },
      ]);
    }),
  );

  it.effect("takes an API's contract package as part of the API", () =>
    Effect.gen(function* () {
      const manifests = yield* compactJsonFiles({
        'package.json': { name: 'shop', workspaces: ['apps/*', 'packages/*'] },
        'apps/api/package.json': {
          name: '@shop/api',
          dependencies: {
            '@effect/platform-bun': 'catalog:',
            '@shop/api-contract': 'workspace:*',
            effect: 'catalog:',
          },
        },
        'packages/api-contract/package.json': {
          name: '@shop/api-contract',
          exports: { '.': './src/index.ts' },
        },
      });
      const config = yield* inferConfig(
        makeMemoryRepo({
          ...manifests,
          'apps/api/src/handlers.ts': 'HttpApiBuilder.group(Api)',
          'packages/api-contract/src/index.ts': 'HttpApi.make("api")',
        }),
      );
      yield* Schema.decodeEffect(ShoemakerConfig)(config);
      assert.deepStrictEqual(config.apps, [
        { name: 'api', kind: 'effect-api' },
      ]);
      assert.deepStrictEqual(config.packages, []);
    }),
  );

  it.effect('falls back to the directory name without a package.json', () =>
    Effect.gen(function* () {
      const config = yield* inferConfig(makeMemoryRepo({}, '/x/Some Repo'));
      assert.deepStrictEqual(config, defaultConfig('some-repo'));
    }),
  );
});
