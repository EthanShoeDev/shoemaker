import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, String } from 'effect';

import type {
  AlchemyProvider,
  App,
  DeployTarget,
  ShoemakerConfig,
  StateStore,
} from '../../../src/config/schema.ts';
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
import { record, stringOf } from '../files.ts';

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
    const { contribution, files, text } = contribute(
      alchemyInfra,
      withInfra(deploy, state),
    );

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
});

describe('Infisical modules', () => {
  const project = '178d6d14-d2ba-467d-9f5f-b1a4773d36c2';

  const modules = (infra: ShoemakerConfig['infra']) =>
    contribute(
      infisicalModules,
      sampleConfig({ apps, secrets: 'infisical', infra }),
    );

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

  describe('Effect UI apps', () => {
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
      scripts['secrets:login'],
      'alchemy-shell --profile work login',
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

// Stacks no e2e preset generates, so nothing else would notice a template
// that stopped being TypeScript or a dependency left out of the catalog.
describe('stacks no preset covers', () => {
  const ci = { repository: 'EthanShoeDev/sample' };

  it.effect.each<readonly [string, Partial<ShoemakerConfig>]>([
    [
      'a CI deploy without a secrets manager',
      {
        secrets: 'none',
        infra: {
          kind: 'alchemy',
          deploy: 'cloudflare',
          state: 'cloudflare',
          ci,
        },
      },
    ],
    [
      'a CI deploy that creates its Infisical project',
      {
        infra: {
          kind: 'alchemy',
          deploy: 'cloudflare',
          state: 'cloudflare',
          infisicalProject: 'sample',
          ci,
        },
      },
    ],
    [
      'a SPA on Cloudflare',
      {
        apps: [{ name: 'app', kind: 'effect-ui', rendering: 'spa' }],
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' },
      },
    ],
    [
      'Postgres state without a secrets manager',
      {
        secrets: 'none',
        infra: { kind: 'alchemy', deploy: 'none', state: 'postgres' },
      },
    ],
  ])('%s parses, with every dependency in the catalog', ([, overrides]) =>
    Effect.forEach(
      [alchemyInfra, githubStack, infisicalModules],
      (generator) => {
        const { contribution, files } = contribute(
          generator,
          sampleConfig({ apps, secrets: 'infisical', ...overrides }),
        );

        assertCatalogComplete(contribution);

        return assertSourcesParse(files);
      },
      { concurrency: 1, discard: true },
    ),
  );
});

describe('credentials stack', () => {
  it('creates a delete-protected project from a slug, and never one from a UUID', () => {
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
      ).text('infra/github.run.ts');

    const created = stackFor('sample');
    assert.include(created, 'ShoemakerInfisical.Project(');
    assert.include(created, 'deleteProtection: true');
    assert.notInclude(
      stackFor('178d6d14-d2ba-467d-9f5f-b1a4773d36c2'),
      'ShoemakerInfisical.Project(',
    );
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
