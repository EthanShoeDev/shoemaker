import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Option, Record, String } from 'effect';

import type {
  AlchemyProvider,
  App,
  DeployTarget,
  ShoemakerConfig,
  StateStore,
} from '../../../src/config/schema.ts';
import { formatContent } from '../../../src/engine/format.ts';
import { generate } from '../../../src/engine/generate.ts';
import { alchemyInfra } from '../../../src/generators/infra/alchemy.ts';
import { deployWorkflowGenerator } from '../../../src/generators/infra/deploy-workflow.ts';
import { githubStack } from '../../../src/generators/infra/github-stack.ts';
import { infraGenerators } from '../../../src/generators/infra/index.ts';
import { infisicalModules } from '../../../src/generators/infra/infisical.ts';
import { profileModule } from '../../../src/generators/infra/profile.ts';
import { readmeFile } from '../../../src/generators/root/readme.ts';
import {
  assertCatalogComplete,
  assertSourcesParse,
  assertStrategies,
  contribute,
  sampleConfig,
} from '../apps/helpers.ts';
import { record, stringOf, textOf } from '../files.ts';

const apps: ReadonlyArray<App> = [
  { name: 'web', kind: 'tanstack-start' },
  { name: 'site', kind: 'effect-ui' },
  { name: 'api', kind: 'effect-api' },
  { name: 'mobile', kind: 'expo' },
];

const withInfra = (
  deploy: DeployTarget,
  state: StateStore,
  secrets: ShoemakerConfig['secrets'] = state === 'local'
    ? 'none'
    : 'infisical',
) => sampleConfig({ apps, secrets, infra: { kind: 'alchemy', deploy, state } });

const run = (deploy: DeployTarget, state: StateStore) =>
  contribute(alchemyInfra, withInfra(deploy, state)).text('alchemy.run.ts');

const combos: ReadonlyArray<readonly [DeployTarget, StateStore]> = [
  ['cloudflare', 'local'],
  ['cloudflare', 'cloudflare'],
  ['aws', 'aws'],
  ['none', 'local'],
  ['none', 'postgres'],
];

describe.each(combos)(
  'alchemy infra (deploy %s, state %s)',
  (deploy, state) => {
    const { contribution, files, byPath, json, text } = contribute(
      alchemyInfra,
      withInfra(deploy, state),
    );

    it('emits one root Stack and no infra package', () => {
      assertStrategies(byPath, [
        ['alchemy.run.ts', 'seed'],
        ['package.json', 'json-merge'],
      ]);
      assert.isFalse(
        Array.some(files, (f) => String.startsWith('packages/infra/')(f.path)),
      );
    });

    it('runs alchemy bare, at fixed stages, and adds shell script when infisical is on', () => {
      const scripts = record(json('package.json').scripts);

      const infraScripts = {
        'infra:dev': 'alchemy dev --stage dev',
        'infra:plan': 'alchemy plan --stage prod',
        'infra:deploy': 'alchemy deploy --yes --stage prod',
        'infra:destroy': 'alchemy destroy --stage prod',
      };

      assert.deepStrictEqual(
        scripts,
        state === 'local'
          ? infraScripts
          : {
              ...infraScripts,
              shell: 'alchemy-shell',
              'secrets:check': 'alchemy-shell check',
              'secrets:set': 'alchemy-shell set',
            },
      );
    });

    it('reads its secrets from Infisical when secrets is infisical', () => {
      const source = text('alchemy.run.ts');
      const devDeps = record(json('package.json').devDependencies);

      if (state === 'local') {
        assert.notInclude(source, 'secrets: stageSecrets,');
        assert.notInclude(source, 'secretDefinitions');
        assert.isFalse(byPath.has('secrets.ts'));
        assert.notProperty(devDeps, '@alchemy.run/infisical');
        assert.notProperty(devDeps, 'shoemaker-alchemy');
      } else {
        assert.include(source, "} from './infra/infisical.ts';");
        assert.include(source, "import * as RootSecrets from './secrets.ts';");
        assert.include(source, 'secrets: stageSecrets,');
        assert.include(
          source,
          'export const secretDefinitions = Secret.all([RootSecrets, ownedSecrets], {\n  store: infisicalStore,\n});',
        );
        assert.include(
          source,
          "export { alchemyProfile } from './infra/profile.ts';",
        );
        assert.strictEqual(byPath.get('secrets.ts')?.strategy, 'seed');
        assert.include(devDeps, {
          '@alchemy.run/infisical': 'catalog:',
          'shoemaker-alchemy': 'catalog:',
        });
      }
    });

    it('refuses other alchemy profiles before the Stack', () => {
      const source = text('alchemy.run.ts');
      assert.include(
        source,
        "import { refuseOtherProfiles } from './infra/profile.ts';",
      );
      const [beforeStack] = String.split(source, 'Alchemy.Stack(');
      assert.include(beforeStack, 'Effect.runSync(refuseOtherProfiles);');
    });

    it('lists every dependency in the catalog', () => {
      assertCatalogComplete(contribution);
    });

    it('leaves credentials to alchemy profiles and gitignores local state', () => {
      assert.deepStrictEqual(
        Array.map(contribution.env ?? [], (v) => v.key),
        ['ALCHEMY_STAGE'],
      );
      assert.include(contribution.gitignore ?? [], '.alchemy/');
    });

    it.effect('emits TypeScript that parses', () => assertSourcesParse(files));
  },
);

describe('infra under a named alchemy profile', () => {
  const config = sampleConfig({
    apps,
    secrets: 'infisical',
    infra: {
      kind: 'alchemy',
      deploy: 'cloudflare',
      state: 'cloudflare',
      profile: 'work',
      ci: { repository: 'EthanShoeDev/sample' },
    },
  });

  it('runs every workstation script under it, and no CI command', () => {
    const scripts = {
      ...record(contribute(alchemyInfra, config).json('package.json').scripts),
      ...record(contribute(githubStack, config).json('package.json').scripts),
    };

    for (const name of [
      'infra:dev',
      'infra:plan',
      'infra:deploy',
      'infra:destroy',
      'infra:github',
      'shell',
    ]) {
      assert.match(stringOf(scripts[name]), / --profile work$/u, name);
    }

    const deploy = contribute(deployWorkflowGenerator, config).text(
      '.github/workflows/deploy.yml',
    );

    assert.include(deploy, 'alchemy deploy --yes --stage');
    assert.notInclude(deploy, '--profile');
  });

  it('names it in an owned infra/profile.ts that both stacks call', () => {
    const { byPath, text } = contribute(profileModule, config);
    assertStrategies(byPath, [['infra/profile.ts', 'owned']]);
    assert.include(
      text('infra/profile.ts'),
      "export const alchemyProfile: string | undefined = 'work';",
    );
    const github = contribute(githubStack, config).text('infra/github.run.ts');
    assert.include(
      github,
      "import { refuseOtherProfiles } from './profile.ts';",
    );
    const [beforeStack] = String.split(github, 'Alchemy.Stack(');
    assert.include(beforeStack, 'Effect.runSync(refuseOtherProfiles);');
  });

  it('writes infra/profile.ts unset without one, and none without alchemy', () => {
    const unset = sampleConfig({
      apps,
      infra: { kind: 'alchemy', deploy: 'none', state: 'local' },
    });

    assert.include(
      contribute(profileModule, unset).text('infra/profile.ts'),
      'export const alchemyProfile: string | undefined = undefined;',
    );
    assert.deepStrictEqual(
      contribute(profileModule, sampleConfig({ apps })).files,
      [],
    );
  });
});

describe('infra without a secrets manager', () => {
  const config = sampleConfig({
    apps,
    secrets: 'none',
    infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
  });

  it('runs the same bare scripts', () => {
    const scripts = record(
      contribute(alchemyInfra, config).json('package.json').scripts,
    );

    assert.strictEqual(
      scripts['infra:deploy'],
      'alchemy deploy --yes --stage prod',
    );
  });

  it('declares no secrets source and installs no Infisical package', () => {
    const { json, text } = contribute(alchemyInfra, config);
    assert.notInclude(text('alchemy.run.ts'), 'secrets:');
    assert.notProperty(
      record(json('package.json').devDependencies),
      '@alchemy.run/infisical',
    );
    assert.deepStrictEqual(contribute(infisicalModules, config).files, []);
  });
});

describe('Infisical modules', () => {
  const project = '178d6d14-d2ba-467d-9f5f-b1a4773d36c2';

  const modules = (infra: ShoemakerConfig['infra']) =>
    contribute(
      infisicalModules,
      sampleConfig({ apps, secrets: 'infisical', infra }),
    );

  it('are owned, so a sync carries fixes to every repo', () => {
    assertStrategies(
      modules({ kind: 'alchemy', deploy: 'aws', state: 'aws' }).byPath,
      [
        ['infra/infisical.ts', 'owned'],
        ['infra/infisical-guard.ts', 'owned'],
      ],
    );
  });

  it('name the configured project, or fail every stack until it is set', () => {
    const set = modules({
      kind: 'alchemy',
      deploy: 'aws',
      state: 'aws',
      infisicalProject: project,
    }).text('infra/infisical.ts');

    assert.include(
      set,
      `export const INFISICAL_PROJECT: string | undefined = '${project}';`,
    );

    const unset = modules({
      kind: 'alchemy',
      deploy: 'aws',
      state: 'aws',
    }).text('infra/infisical.ts');

    assert.include(
      unset,
      'export const INFISICAL_PROJECT: string | undefined = undefined;',
    );
    assert.include(unset, '[infisicalGuard, missingProject]');
  });

  it('leave the profile to infra/profile.ts', () => {
    assert.notInclude(
      modules({
        kind: 'alchemy',
        deploy: 'aws',
        state: 'aws',
        profile: 'personal',
      }).text('infra/infisical.ts'),
      'alchemyProfile',
    );
  });

  it('load /ci only for a Cloudflare CI deploy', () => {
    const cloudflareCi = modules({
      kind: 'alchemy',
      deploy: 'cloudflare',
      state: 'cloudflare',
      infisicalProject: project,
      ci: { repository: 'acme/sample' },
    }).text('infra/infisical.ts');

    assert.include(cloudflareCi, "path: '/ci'");
    assert.include(cloudflareCi, 'ciFolder(INFISICAL_PROJECT),');

    const awsCi = modules({
      kind: 'alchemy',
      deploy: 'aws',
      state: 'aws',
      infisicalProject: project,
      ci: { repository: 'acme/sample' },
    }).text('infra/infisical.ts');

    assert.notInclude(awsCi, '/ci');
  });

  it('put the guard first and name the profile command in it', () => {
    const { text } = modules({
      kind: 'alchemy',
      deploy: 'cloudflare',
      state: 'local',
      infisicalProject: project,
    });

    assert.include(
      text('infra/infisical.ts'),
      'infisicalGuard,\n        Infisical.Secrets(infisicalTarget(stage)),',
    );
    assert.include(
      text('infra/infisical-guard.ts'),
      '--set apiBaseUrl=env:INFISICAL_DOMAIN',
    );
  });

  it('read and write one target, and define the state URL under Postgres', () => {
    const local = modules({
      kind: 'alchemy',
      deploy: 'none',
      state: 'local',
      infisicalProject: project,
    }).text('infra/infisical.ts');

    assert.include(
      local,
      'export const infisicalTarget = (stage: string): InfisicalTarget => ({',
    );
    assert.include(local, 'target: infisicalTarget,');
    assert.include(local, 'export const ownedSecrets = {};');
    assert.notInclude(local, 'STATE_DATABASE_URL');

    const postgres = modules({
      kind: 'alchemy',
      deploy: 'none',
      state: 'postgres',
      infisicalProject: project,
    }).text('infra/infisical.ts');

    assert.include(
      postgres,
      "export const StateDatabaseUrl = Secret.redacted('STATE_DATABASE_URL', {",
    );
    assert.include(
      postgres,
      'export const ownedSecrets = { StateDatabaseUrl };',
    );
  });

  it.effect('emit TypeScript that parses', () =>
    assertSourcesParse(
      modules({
        kind: 'alchemy',
        deploy: 'cloudflare',
        state: 'cloudflare',
        infisicalProject: project,
        ci: { repository: 'acme/sample' },
      }).files,
    ),
  );
});

describe('deploy targets', () => {
  it('deploys sites and the API Worker to Cloudflare', () => {
    const source = run('cloudflare', 'local');
    assert.include(source, "Cloudflare.Website.Vite('Web'");
    assert.include(source, "Cloudflare.Website.StaticSite('Site'");
    assert.include(
      source,
      "rootDir: path.resolve(import.meta.dirname, 'apps/web')",
    );
    assert.include(source, "import Api from './apps/api/src/worker.ts';");
    assert.include(source, 'const api = yield* Api;');
    assert.include(source, 'providers: Cloudflare.providers()');
    assert.notInclude(source, 'Mobile');
  });

  it("installs the Stack's imports at the root, where alchemy runs", () => {
    const { json } = contribute(alchemyInfra, withInfra('cloudflare', 'local'));
    const devDependencies = record(json('package.json').devDependencies);
    assert.strictEqual(devDependencies['@alchemy.run/cloudflare'], 'catalog:');
    assert.isUndefined(devDependencies['@sample/api']);
  });

  it('keys the root typecheck and lint on the Worker sources', () => {
    const { contribution } = contribute(
      alchemyInfra,
      withInfra('cloudflare', 'local'),
    );

    const tasks = contribution.tasks ?? [];
    assert.deepStrictEqual(
      Array.map(tasks, (task) => [task.name, task.root, task.inputs]),
      Array.map(['typecheck', 'oxlint:check', 'oxlint:fix'], (name) => [
        name,
        true,
        [
          'apps/api/package.json',
          'apps/api/src/**',
          'packages/api-contract/package.json',
          'packages/api-contract/src/**',
        ],
      ]),
    );
  });

  it('deploys sites to AWS, which has no Worker for the API', () => {
    const source = run('aws', 'aws');
    assert.include(source, "AWS.Website.TanStackStart('Web'");
    assert.include(source, "AWS.Website.StaticSite('Site'");
    assert.notInclude(source, 'Api');
    const { contribution } = contribute(alchemyInfra, withInfra('aws', 'aws'));
    assert.deepStrictEqual(contribution.tasks, []);
  });

  describe('Effect UI apps', () => {
    const effectUi = (deploy: DeployTarget, app: App) =>
      contribute(
        alchemyInfra,
        sampleConfig({
          apps: [app],
          infra: { kind: 'alchemy', deploy, state: 'local' },
        }),
      );

    it.effect(
      'put a Worker over the build on Cloudflare, with the domain',
      () =>
        Effect.gen(function* () {
          const { files, text, json } = effectUi('cloudflare', {
            name: 'site',
            kind: 'effect-ui',
            domain: 'example.com',
          });

          const source = text('alchemy.run.ts');
          assert.include(source, "Cloudflare.Website.StaticSite('Site'");
          assert.include(
            source,
            "cwd: path.resolve(import.meta.dirname, 'apps/site')",
          );
          assert.include(source, "command: 'bun run build'");
          assert.include(source, "outdir: 'dist/client'");
          assert.include(
            source,
            "main: path.resolve(import.meta.dirname, 'apps/site/src/worker.ts')",
          );
          assert.include(source, "domain: stage === 'prod' ? 'example.com' : ");
          assert.include(source, 'const stage = yield* Alchemy.Stage;');
          // StaticSite builds with the app's own command.
          assert.notProperty(
            record(json('package.json').devDependencies),
            '@alchemy.run/frontend-frameworks',
          );
          yield* assertSourcesParse(files);
        }),
    );

    it('serve a SPA shell for every miss on Cloudflare', () => {
      const source = effectUi('cloudflare', {
        name: 'app',
        kind: 'effect-ui',
        rendering: 'spa',
      }).text('alchemy.run.ts');

      assert.include(source, "outdir: 'dist'");
      assert.include(
        source,
        "assets: { notFoundHandling: 'single-page-application' }",
      );
      assert.notInclude(source, 'main:');
      assert.notInclude(source, 'Alchemy.Stage');
    });

    it.effect('deploy statically to AWS, saying SSR is not wired', () =>
      Effect.gen(function* () {
        const { files, text } = effectUi('aws', {
          name: 'site',
          kind: 'effect-ui',
        });

        const source = text('alchemy.run.ts');
        assert.include(source, "AWS.Website.StaticSite('Site'");
        assert.include(
          source,
          "build: { command: 'bun run build', output: 'dist/client' }",
        );
        assert.include(source, 'on-demand rendering (dist/server) is');
        assert.include(source, "errorPage: '404.html'");
        assert.notInclude(source, 'worker.ts');
        yield* assertSourcesParse(files);

        const spa = effectUi('aws', {
          name: 'app',
          kind: 'effect-ui',
          rendering: 'spa',
        }).text('alchemy.run.ts');

        assert.include(
          spa,
          "build: { command: 'bun run build', output: 'dist' }",
        );
        assert.include(spa, 'spa: true');
      }),
    );

    it('emit the Worker only for a server-rendered app on Cloudflare', () => {
      const worker = 'apps/site/src/worker.ts';

      const generated = (deploy: DeployTarget, app: App) =>
        Array.some(
          generate(
            sampleConfig({
              apps: [app],
              infra: { kind: 'alchemy', deploy, state: 'local' },
            }),
          ).files,
          (file) => file.path === worker,
        );

      assert.isTrue(
        generated('cloudflare', { name: 'site', kind: 'effect-ui' }),
      );
      assert.isFalse(generated('aws', { name: 'site', kind: 'effect-ui' }));
      assert.isFalse(
        generated('cloudflare', {
          name: 'site',
          kind: 'effect-ui',
          rendering: 'spa',
        }),
      );
    });
  });

  it('deploys no Worker for a Bun-only API', () => {
    const source = contribute(
      alchemyInfra,
      sampleConfig({
        apps: [{ name: 'api', kind: 'effect-api', runtime: 'bun' }],
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    ).text('alchemy.run.ts');

    assert.notInclude(source, 'worker.ts');
  });

  it('starts an empty Stack with no providers when nothing deploys', () => {
    const source = run('none', 'local');
    assert.include(source, 'providers: Layer.empty');
    assert.include(source, 'Effect.succeed({})');
    assert.notInclude(source, '@alchemy.run/');
  });

  it('contributes nothing without alchemy', () => {
    const { files } = contribute(alchemyInfra, sampleConfig({ apps }));
    assert.deepStrictEqual(files, []);
  });
});

describe('state stores', () => {
  it('keeps state where the config says, independent of the deploy target', () => {
    assert.include(run('cloudflare', 'local'), 'state: Alchemy.localState()');
    assert.include(
      run('cloudflare', 'cloudflare'),
      'state: Cloudflare.state()',
    );
    const mixed = run('cloudflare', 'aws');
    assert.include(mixed, 'state: AWS.state()');
    assert.include(mixed, "import * as AWS from '@alchemy.run/aws';");
    assert.include(mixed, 'providers: Cloudflare.providers()');
    assert.include(run('none', 'aws'), 'providers: Layer.empty');
  });

  it("keeps Postgres state with Alchemy's store, its URL from the secrets", () => {
    const { text, json } = contribute(
      alchemyInfra,
      withInfra('none', 'postgres'),
    );

    const source = text('alchemy.run.ts');
    assert.include(source, 'state: postgresState({ url: StateDatabaseUrl }),');
    assert.include(source, '  StateDatabaseUrl,\n');
    assert.notInclude(source, 'Config.Redacted');
    assert.include(
      source,
      "import { postgresState } from '@alchemy.run/sql/PostgresState';",
    );
    assert.include(source, 'unencrypted');
    assert.include(source, 'secrets: stageSecrets,');
    assert.notInclude(source, 'Cloudflare');
    assert.notInclude(source, 'AWS');
    const devDeps = record(json('package.json').devDependencies);
    assert.include(devDeps, {
      '@alchemy.run/sql': 'catalog:',
      '@effect/sql-pg': 'catalog:',
    });
    assert.notProperty(devDeps, '@alchemy.run/cloudflare');
    assert.notProperty(devDeps, '@alchemy.run/aws');
  });

  it('says local state is enough while a secrets-only Stack makes nothing', () => {
    const source = contribute(
      alchemyInfra,
      withInfra('none', 'local', 'infisical'),
    ).text('alchemy.run.ts');

    assert.include(source, 'holds nothing while this Stack makes');
    assert.include(source, 'state: Alchemy.localState(),');
    assert.include(source, 'secrets: stageSecrets,');
    const deploying = run('cloudflare', 'local');
    assert.notInclude(deploying, 'holds nothing');
  });

  it('passes the profile to the secrets scripts', () => {
    const config = sampleConfig({
      apps,
      secrets: 'infisical',
      infra: {
        kind: 'alchemy',
        deploy: 'none',
        state: 'local',
        profile: 'work',
      },
    });

    const scripts = record(
      contribute(alchemyInfra, config).json('package.json').scripts,
    );

    assert.strictEqual(
      scripts['secrets:check'],
      'alchemy-shell --profile work check',
    );
    assert.strictEqual(
      scripts['secrets:set'],
      'alchemy-shell --profile work set',
    );
  });

  it('says Postgres state reads its URL from the shell without Infisical', () => {
    const config = withInfra('none', 'postgres', 'none');
    const source = contribute(alchemyInfra, config).text('alchemy.run.ts');
    assert.include(source, "read from your shell's");
    assert.notInclude(source, 'Infisical');
    const readme = contribute(readmeFile, config).text('README.md');
    assert.include(readme, "read from\nyour shell's environment");
    assert.notInclude(readme, 'Infisical');
  });
});

describe('providers', () => {
  const withProviders = (
    deploy: DeployTarget,
    providers: ReadonlyArray<AlchemyProvider>,
  ) =>
    contribute(
      alchemyInfra,
      sampleConfig({
        apps,
        infra: { kind: 'alchemy', deploy, state: 'local', providers },
      }),
    );

  it('registers GitHub alone, with no cloud', () => {
    const { text, json } = withProviders('none', ['github']);
    const source = text('alchemy.run.ts');
    assert.include(source, "import * as GitHub from '@alchemy.run/github';");
    assert.include(source, 'providers: GitHub.providers()');
    assert.include(source, 'Effect.succeed({})');
    assert.notInclude(source, 'Layer');
    const devDependencies = record(json('package.json').devDependencies);
    assert.property(devDependencies, '@alchemy.run/github');
    assert.notProperty(devDependencies, '@alchemy.run/cloudflare');
  });

  it('layers AWS under the providers that need its ProfileStore', () => {
    const source = withProviders('aws', ['github']).text('alchemy.run.ts');
    assert.include(
      source,
      'providers: GitHub.providers().pipe(Layer.provideMerge(AWS.providers()))',
    );
    assert.include(
      withProviders('aws', []).text('alchemy.run.ts'),
      'providers: AWS.providers()',
    );
  });

  it('registers none at all', () => {
    const source = withProviders('none', []).text('alchemy.run.ts');
    assert.include(source, 'providers: Layer.empty');
    assert.notInclude(source, '@alchemy.run/');
  });

  it("always includes the deploy target's provider", () => {
    const source = withProviders('cloudflare', ['github']).text(
      'alchemy.run.ts',
    );

    assert.include(
      source,
      'providers: Layer.mergeAll(Cloudflare.providers(), GitHub.providers())',
    );
    assert.include(source, "import { Effect, Layer, Path } from 'effect';");
  });

  it.effect('lists every provider import, AWS layered under the rest', () =>
    Effect.gen(function* () {
      const source = withProviders('aws', ['cloudflare', 'github']).text(
        'alchemy.run.ts',
      );

      const formatted = yield* formatContent('alchemy.run.ts', source);
      assert.include(
        formatted,
        '    providers: Layer.mergeAll(Cloudflare.providers(), GitHub.providers()).pipe(\n      Layer.provideMerge(AWS.providers()),\n    ),',
      );

      const imports = Array.filter(String.split(source, '\n'), (line) =>
        String.startsWith('import * as')(line),
      );

      assert.deepStrictEqual(imports, [
        "import * as AWS from '@alchemy.run/aws';",
        "import * as Cloudflare from '@alchemy.run/cloudflare';",
        "import * as GitHub from '@alchemy.run/github';",
        "import * as Alchemy from 'alchemy';",
      ]);
    }),
  );
});

describe('a served API', () => {
  it('deploys inside its site, not as its own Worker', () => {
    const source = contribute(
      alchemyInfra,
      sampleConfig({
        apps: [
          { name: 'web', kind: 'tanstack-start', api: 'api' },
          { name: 'api', kind: 'effect-api' },
        ],
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    ).text('alchemy.run.ts');

    assert.include(source, "Cloudflare.Website.Vite('Web'");
    assert.notInclude(source, 'worker.ts');
  });
});

describe('registration', () => {
  it('is part of the generator pipeline', () => {
    assert.include(infraGenerators, alchemyInfra);
    const { files } = generate(withInfra('cloudflare', 'local'));
    const paths = Array.map(files, (file) => file.path);
    assert.includeMembers(paths, [
      'alchemy.run.ts',
      'apps/web/vite.config.ts',
      'apps/api/src/worker.ts',
    ]);
    assert.notInclude(paths, 'packages/infra/package.json');
  });
});

const withCi = (
  deploy: 'cloudflare' | 'aws',
  overrides: Partial<ShoemakerConfig> = {},
) =>
  sampleConfig({
    apps,
    secrets: 'infisical',
    infra: {
      kind: 'alchemy',
      deploy,
      state: deploy,
      ci: { repository: 'EthanShoeDev/sample' },
    },
    ...overrides,
  });

describe('credentials stack', () => {
  it.effect('mints a Cloudflare token and writes it to Infisical /ci', () =>
    Effect.gen(function* () {
      const { contribution, files, byPath, text, json } = contribute(
        githubStack,
        withCi('cloudflare'),
      );

      assertStrategies(byPath, [['infra/github.run.ts', 'seed']]);
      const stack = text('infra/github.run.ts');
      assert.include(stack, "const owner = 'EthanShoeDev';");
      assert.include(stack, "const repository = 'sample';");
      assert.include(stack, "'sample-github'");
      assert.include(stack, 'state: Cloudflare.state()');
      assert.include(stack, 'Cloudflare.ApiToken.AccountApiToken(');

      for (const group of ['Workers Scripts Write', 'Secrets Store Write'])
        assert.include(stack, `'${group}'`);
      assert.include(stack, "Infisical.Secret('CiCloudflareApiToken'");
      assert.include(stack, "name: 'CLOUDFLARE_API_TOKEN'");
      assert.include(stack, "name: 'CLOUDFLARE_ACCOUNT_ID'");
      // The stack makes the folder before writing to it.
      const [beforeSecrets] = String.split(stack, 'Infisical.Secret(');
      assert.include(
        beforeSecrets,
        "const ciFolder = yield* ShoemakerInfisical.Folder('CiFolder', {",
      );
      assert.include(beforeSecrets, "name: 'ci',");
      assert.include(stack, 'path: ciFolder.secretPath,');
      assert.notInclude(stack, "path: '/ci'");
      assert.notInclude(stack, 'GitHub.Secret(');
      assert.notInclude(stack, 'AWS');
      yield* assertSourcesParse(files);
      assertCatalogComplete(contribution);
      assert.strictEqual(
        record(json('package.json').scripts)['infra:github'],
        'alchemy deploy --config infra/github.run.ts --yes --stage prod',
      );
    }),
  );

  it('says which Cloudflare login can mint the token', () => {
    const stack = contribute(githubStack, withCi('cloudflare')).text(
      'infra/github.run.ts',
    );

    assert.include(stack, '"Account API Token Provisioning"');
    assert.include(stack, 'API Tokens Write');
    assert.include(stack, 'bunx alchemy profile edit --reconfigure Cloudflare');
    assert.notInclude(stack, "can't mint");
  });

  it('grants zone permissions only when an app binds a domain', () => {
    const plain = contribute(githubStack, withCi('cloudflare')).text(
      'infra/github.run.ts',
    );

    assert.notInclude(plain, "'Zone Read'");
    assert.notInclude(plain, 'com.cloudflare.api.account.zone.*');

    const stack = contribute(
      githubStack,
      withCi('cloudflare', {
        apps: [{ name: 'site', kind: 'effect-ui', domain: 'sample.dev' }],
      }),
    ).text('infra/github.run.ts');

    assert.include(
      stack,
      "permissionGroups: ['Zone Read', 'Workers Routes Write', 'DNS Write']",
    );
    assert.include(stack, "'com.cloudflare.api.account.zone.*': '*'");
  });

  it.effect('keeps Postgres state from the shell for infra:github', () =>
    Effect.gen(function* () {
      const base = withCi('cloudflare');

      const config =
        base.infra.kind === 'alchemy'
          ? { ...base, infra: { ...base.infra, state: 'postgres' as const } }
          : base;

      const { contribution, files, text, json } = contribute(
        githubStack,
        config,
      );

      const stack = text('infra/github.run.ts');
      assert.include(
        stack,
        "state: postgresState({ url: Config.Redacted('STATE_DATABASE_URL') })",
      );
      assert.include(stack, 'reads from your shell');
      assert.notInclude(stack, 'Cloudflare.state()');
      const devDeps = record(json('package.json').devDependencies);
      assert.include(devDeps, {
        '@alchemy.run/sql': 'catalog:',
        '@effect/sql-pg': 'catalog:',
      });
      yield* assertSourcesParse(files);
      assertCatalogComplete(contribution);
      const readme = contribute(readmeFile, config).text('README.md');
      assert.include(readme, 'STATE_DATABASE_URL');
      assert.include(readme, '`bun run infra:github`');
    }),
  );

  it('marks which token groups only hand-added resources need', () => {
    const stack = contribute(githubStack, withCi('cloudflare')).text(
      'infra/github.run.ts',
    );

    const [always, byHand] = String.split(stack, 'added to the Stack by hand');

    for (const group of [
      'Workers Scripts Write',
      'Account Settings Write',
      'Secrets Store Write',
      'Workers Tail Read',
    ])
      assert.include(always, `'${group}'`);

    for (const group of [
      'Workers KV Storage Write',
      'Workers R2 Storage Write',
      'D1 Write',
      'Queues Write',
      'Pages Write',
    ]) {
      assert.notInclude(always, `'${group}'`);
      assert.include(byHand, `'${group}'`);
    }
  });

  it.effect('trusts only this repository through GitHub OIDC on AWS', () =>
    Effect.gen(function* () {
      const { files, text } = contribute(githubStack, withCi('aws'));
      const stack = text('infra/github.run.ts');
      assert.include(stack, 'AWS.IAM.OpenIDConnectProvider(');
      assert.include(stack, 'https://token.actions.githubusercontent.com');
      // oxlint-disable-next-line eslint/no-template-curly-in-string -- the generated template literal is the expected output
      assert.include(stack, '`repo:${owner}/${repository}:*`');
      assert.include(stack, "name: 'AWS_ROLE_ARN'");
      assert.include(stack, "name: 'AWS_REGION'");
      assert.include(stack, 'state: AWS.state()');
      // OIDC: no AWS key is ever written to GitHub.
      assert.notInclude(stack, 'AWS_ACCESS_KEY_ID');
      assert.notInclude(stack, 'Cloudflare');
      assert.notInclude(stack, 'ShoemakerInfisical.Folder(');
      yield* assertSourcesParse(files);
    }),
  );

  it('creates the CI identity and stores no Infisical credential in GitHub', () => {
    const stack = contribute(githubStack, withCi('cloudflare')).text(
      'infra/github.run.ts',
    );

    assert.include(stack, "Infisical.ProjectIdentity('CiIdentity'");
    assert.include(stack, "roles: ['viewer']");
    assert.include(
      stack,
      // oxlint-disable-next-line eslint/no-template-curly-in-string -- the generated template literal is the expected output
      'boundClaims: { repository: `${owner}/${repository}` }',
    );
    assert.include(stack, 'INFISICAL_IDENTITY_ID: ci.id');
    assert.include(stack, 'INFISICAL_API_URL: infisicalUrl');
    assert.include(stack, 'secrets: [infisicalGuard]');
    assert.notInclude(stack, 'INFISICAL_CLIENT');
    // Read before any resource, so an unset one fails first.
    const before = String.split(stack, 'AccountApiToken(')[0] ?? '';
    assert.include(before, 'yield* infisicalProject');
    assert.include(before, "Config.Redacted('INFISICAL_DOMAIN')");
  });

  it.effect(
    'creates the Infisical project at its slug, or uses a hand-made one by UUID',
    () =>
      Effect.gen(function* () {
        const stackFor = (infisicalProject: string) =>
          contribute(
            githubStack,
            sampleConfig({
              apps,
              secrets: 'infisical',
              infra: {
                kind: 'alchemy',
                deploy: 'cloudflare',
                state: 'cloudflare',
                infisicalProject,
                ci: { repository: 'EthanShoeDev/sample' },
              },
            }),
          );

        const bySlug = stackFor('sample');
        const created = bySlug.text('infra/github.run.ts');
        assert.include(
          created,
          "import * as ShoemakerInfisical from 'shoemaker-alchemy/infisical';",
        );
        assert.include(created, 'ShoemakerInfisical.providers()');
        assert.include(created, 'deleteProtection: true');

        // The CI identity and /ci secrets go into the project it created.
        const [beforeIdentity] = String.split(
          created,
          "Infisical.ProjectIdentity('CiIdentity'",
        );

        assert.include(
          beforeIdentity,
          "const { id: project } = yield* ShoemakerInfisical.Project('Project', {",
        );
        assert.includeMembers(
          Record.keys(record(bySlug.json('package.json').devDependencies)),
          ['shoemaker-alchemy', '@distilled.cloud/infisical'],
        );
        yield* assertSourcesParse(bySlug.files);
        assertCatalogComplete(bySlug.contribution);

        const byId = stackFor('178d6d14-d2ba-467d-9f5f-b1a4773d36c2');
        const used = byId.text('infra/github.run.ts');
        assert.include(used, 'const project = yield* infisicalProject;');
        assert.notInclude(used, 'ShoemakerInfisical.Project(');
        // The /ci folder still comes from shoemaker-alchemy.
        assert.include(used, "ShoemakerInfisical.Folder('CiFolder'");
        assert.include(used, 'ShoemakerInfisical.providers()');
        assert.includeMembers(
          Record.keys(record(byId.json('package.json').devDependencies)),
          ['shoemaker-alchemy', '@distilled.cloud/infisical'],
        );
        yield* assertSourcesParse(byId.files);
        assertCatalogComplete(byId.contribution);
      }),
  );

  it('keeps Cloudflare credentials in Actions secrets without a secrets manager', () => {
    const plain = contribute(
      githubStack,
      withCi('cloudflare', { secrets: 'none' }),
    ).text('infra/github.run.ts');

    assert.include(plain, "GitHub.Secret('CloudflareApiToken'");
    assert.notInclude(plain, 'Infisical');
    assert.notInclude(plain, 'Config');
  });

  it('is absent without infra.ci', () => {
    const { files } = contribute(
      githubStack,
      withInfra('cloudflare', 'cloudflare'),
    );

    assert.deepStrictEqual(files, []);
    assert.include(infraGenerators, githubStack);
  });

  it('makes knip treat only stacks in infra/, and scripts/, as entry points', () => {
    const withStack = generate(withCi('cloudflare'));

    const knip = (files: typeof withStack.files) =>
      Array.findFirst(files, (file) => file.path === 'knip.ts').pipe(
        Option.map(textOf),
        Option.getOrElse(() => ''),
      );

    assert.include(
      knip(withStack.files),
      "entry: ['*.ts', 'scripts/**/*.ts', 'infra/**/*.run.ts']",
    );
    assert.include(
      knip(generate(withInfra('cloudflare', 'cloudflare')).files),
      "entry: ['*.ts', 'scripts/**/*.ts', 'infra/**/*.run.ts'] }",
    );
    assert.include(
      knip(
        generate({ ...withCi('cloudflare'), infra: { kind: 'none' } }).files,
      ),
      "entry: ['*.ts', 'scripts/**/*.ts'] }",
    );
  });
});

describe('deploy workflow', () => {
  const workflow = (config: ShoemakerConfig) =>
    contribute(deployWorkflowGenerator, config).text(
      '.github/workflows/deploy.yml',
    );

  it('deploys prod after CI passes, never for a fork, never cancelled', () => {
    const yml = workflow(withCi('cloudflare'));
    assert.include(yml, 'workflow_run:\n    workflows: [CI]');
    assert.include(yml, "github.event.workflow_run.conclusion == 'success'");
    assert.include(
      yml,
      'github.event.workflow_run.head_repository.full_name == github.repository',
    );
    assert.include(yml, `ref: \${{ github.event.workflow_run.head_sha }}`);
    assert.include(yml, 'cancel-in-progress: false');
    assert.notInclude(yml, 'cancel-in-progress: true');
    assert.include(yml, 'alchemy provider check-env Infisical GitHub');
    assert.include(yml, 'alchemy deploy --yes --stage "$STAGE"');
    assert.include(
      yml,
      `INFISICAL_IDENTITY_ID: \${{ secrets.INFISICAL_IDENTITY_ID }}`,
    );
    assert.include(yml, `INFISICAL_API_URL: \${{ secrets.INFISICAL_API_URL }}`);
    // Infisical holds the Cloudflare credentials; GitHub no Infisical login.
    assert.notInclude(yml, 'CLOUDFLARE_API_TOKEN');
    assert.notInclude(yml, 'INFISICAL_CLIENT');
    assert.notInclude(yml, 'varlock');
    assert.include(yml, 'id-token: write');
  });

  it('passes Cloudflare credentials from Actions secrets without a secrets manager', () => {
    const yml = workflow(withCi('cloudflare', { secrets: 'none' }));
    assert.include(
      yml,
      `CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}`,
    );
    assert.include(yml, 'run: alchemy provider check-env\n');
    assert.notInclude(yml, 'INFISICAL');
    assert.notInclude(yml, 'id-token');
  });

  it('previews each pull request and destroys it on close, never prod', () => {
    const yml = workflow(withCi('cloudflare'));
    assert.include(yml, 'pull_request:\n    types: [closed]');
    assert.include(
      yml,
      "format('pr-{0}', github.event.workflow_run.pull_requests[0].number)",
    );
    assert.include(yml, 'alchemy deploy --yes --stage "$STAGE"');
    assert.include(yml, 'alchemy destroy --yes --stage "$STAGE"');
    assert.include(yml, 'cleanup never destroys prod');
    assert.include(yml, 'gh pr view');
    assert.include(yml, 'pull-requests: write');
  });

  it('deploys only prod without previews, through OIDC on AWS', () => {
    const yml = workflow(
      sampleConfig({
        apps,
        secrets: 'infisical',
        infra: {
          kind: 'alchemy',
          deploy: 'aws',
          state: 'aws',
          ci: { repository: 'EthanShoeDev/sample', previews: false },
        },
      }),
    );

    assert.notInclude(yml, 'pull_request:');
    assert.notInclude(yml, 'cleanup:');
    assert.include(yml, 'STAGE: prod');
    assert.include(yml, 'id-token: write');
    assert.include(yml, `role-to-assume: \${{ vars.AWS_ROLE_ARN }}`);
    assert.notInclude(yml, 'AWS_SECRET_ACCESS_KEY');
    assert.include(yml, 'alchemy provider check-env Infisical GitHub AWS');
    assert.include(yml, 'run: alchemy deploy --yes --stage prod');
  });

  it('is absent without infra.ci', () => {
    const { files } = contribute(
      deployWorkflowGenerator,
      withInfra('cloudflare', 'cloudflare'),
    );

    assert.deepStrictEqual(files, []);
    assert.include(infraGenerators, deployWorkflowGenerator);
  });

  it('writes the same files for Gitea as without infra.ci', () => {
    const gitea = generate(
      withCi('cloudflare', {
        infra: {
          kind: 'alchemy',
          deploy: 'cloudflare',
          state: 'cloudflare',
          ci: { forge: 'gitea', repository: 'acme/sample' },
        },
      }),
    );

    const none = generate(
      withCi('cloudflare', {
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' },
      }),
    );

    assert.deepStrictEqual(gitea.files, none.files);
    const paths = Array.map(gitea.files, (file) => file.path);
    assert.notInclude(paths, 'infra/github.run.ts');
    assert.notInclude(paths, '.github/workflows/deploy.yml');
  });

  it('leaves a repo with its own CI the credentials, not the workflow', () => {
    const ownCi = generate(withCi('cloudflare', { ci: 'none' }));
    const paths = Array.map(ownCi.files, (file) => file.path);
    assert.include(paths, 'infra/github.run.ts');
    assert.include(paths, 'infra/infisical.ts');
    assert.notInclude(paths, '.github/workflows/deploy.yml');
    assert.notInclude(paths, '.github/workflows/ci.yml');
  });
});

describe('the app Stack with previews', () => {
  const site: App = { name: 'site', kind: 'effect-ui', domain: 'sample.dev' };

  it.effect('comments the stage URLs on the pull request', () =>
    Effect.gen(function* () {
      const { files, text } = contribute(alchemyInfra, withCi('cloudflare'));
      const source = text('alchemy.run.ts');
      assert.include(source, 'GitHub.providers()');
      assert.include(source, "GitHub.Comment('PreviewComment'");
      assert.include(source, 'issueNumber: github.pr');
      assert.include(source, `\${web.url}`);
      yield* assertSourcesParse(files);

      const off = contribute(
        alchemyInfra,
        sampleConfig({
          apps,
          infra: {
            kind: 'alchemy',
            deploy: 'cloudflare',
            state: 'cloudflare',
            ci: { repository: 'EthanShoeDev/sample', previews: false },
          },
        }),
      ).text('alchemy.run.ts');

      assert.notInclude(off, 'GitHub');
    }),
  );

  it.effect('binds the domain on prod and a subdomain elsewhere', () =>
    Effect.gen(function* () {
      const { files, text } = contribute(
        alchemyInfra,
        sampleConfig({
          apps: [site],
          infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
        }),
      );

      const source = text('alchemy.run.ts');
      assert.include(source, 'const stage = yield* Alchemy.Stage;');
      assert.include(
        source,
        // oxlint-disable-next-line eslint/no-template-curly-in-string -- the generated template literal is the expected output
        "domain: stage === 'prod' ? 'sample.dev' : `${String.replaceAll('_', '-')(stage)}.sample.dev`",
      );
      assert.notInclude(source, 'const host =');
      assert.include(source, 'String');
      yield* assertSourcesParse(files);
    }),
  );

  it.effect('names the hostname once several apps bind a domain', () =>
    Effect.gen(function* () {
      const { files, text } = contribute(
        alchemyInfra,
        sampleConfig({
          apps: [site, { name: 'docs', kind: 'effect-ui', domain: 'docs.dev' }],
          infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
        }),
      );

      const source = text('alchemy.run.ts');
      assert.include(
        source,
        // oxlint-disable-next-line eslint/no-template-curly-in-string -- the generated template literal is the expected output
        "stage === 'prod' ? domain : `${String.replaceAll('_', '-')(stage)}.${domain}`",
      );
      assert.include(source, "domain: host('sample.dev')");
      assert.include(source, "domain: host('docs.dev')");
      yield* assertSourcesParse(files);
    }),
  );
});
