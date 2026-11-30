import { assert, describe, it } from '@effect/vitest';
import { Array as Arr, Effect, Option, String as Str } from 'effect';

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
import {
  assertCatalogComplete,
  assertSourcesParse,
  assertStrategies,
  contribute,
  sampleConfig,
} from '../apps/helpers.ts';
import { record, textOf } from '../files.ts';

const apps: ReadonlyArray<App> = [
  { name: 'web', kind: 'tanstack-start' },
  { name: 'site', kind: 'foldkit' },
  { name: 'api', kind: 'effect-api' },
  { name: 'mobile', kind: 'expo' },
];

const withInfra = (deploy: DeployTarget, state: StateStore) =>
  sampleConfig({ apps, infra: { kind: 'alchemy', deploy, state } });

const run = (deploy: DeployTarget, state: StateStore) =>
  contribute(alchemyInfra, withInfra(deploy, state)).text('alchemy.run.ts');

const combos: ReadonlyArray<readonly [DeployTarget, StateStore]> = [
  ['cloudflare', 'local'],
  ['cloudflare', 'cloudflare'],
  ['aws', 'aws'],
  ['none', 'local'],
];

describe.each(combos)(
  'alchemy infra (deploy %s, state %s)',
  (deploy, state) => {
    const { contribution, files, byPath, json } = contribute(
      alchemyInfra,
      withInfra(deploy, state),
    );

    it('emits one root Stack and no infra package', () => {
      assertStrategies(byPath, [
        ['alchemy.run.ts', 'seed'],
        ['package.json', 'json-merge'],
      ]);
      assert.isFalse(
        Arr.some(files, (f) => Str.startsWith('packages/infra/')(f.path)),
      );
    });

    it('wraps the root infra scripts with the secrets manager, at fixed stages', () => {
      const scripts = record(json('package.json').scripts);
      const prod = 'APP_ENV=production varlock run -- alchemy';
      assert.deepStrictEqual(scripts, {
        'infra:dev': 'varlock run -- alchemy dev --stage dev',
        'infra:plan': `${prod} plan --stage prod`,
        'infra:deploy': `${prod} deploy --yes --stage prod`,
        'infra:destroy': `${prod} destroy --stage prod`,
      });
    });

    it('lists every dependency in the catalog', () => {
      assertCatalogComplete(contribution);
    });

    it('leaves credentials to alchemy profiles and gitignores local state', () => {
      assert.deepStrictEqual(
        Arr.map(contribution.env ?? [], (v) => v.key),
        ['ALCHEMY_STAGE', 'ALCHEMY_PROFILE'],
      );
      assert.include(contribution.gitignore ?? [], '.alchemy/');
    });

    it.effect('emits TypeScript that parses', () => assertSourcesParse(files));
  },
);

describe('infra scripts under secretspec', () => {
  it('routes the CLI through a plain alchemy script knip can trace', () => {
    const { json } = contribute(
      alchemyInfra,
      sampleConfig({
        apps,
        secrets: 'secretspec',
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    );
    const scripts = record(json('package.json').scripts);
    const via = (profile: string, args: string) =>
      `secretspec run --profile ${profile} -- bun run alchemy ${args}`;
    assert.deepStrictEqual(scripts, {
      alchemy: 'alchemy',
      'infra:dev': via('development', 'dev --stage dev'),
      'infra:plan': via('production', 'plan --stage prod'),
      'infra:deploy': via('production', 'deploy --yes --stage prod'),
      'infra:destroy': via('production', 'destroy --stage prod'),
    });
  });

  it('runs bare alchemy without a secrets manager', () => {
    const { json } = contribute(
      alchemyInfra,
      sampleConfig({
        apps,
        secrets: 'none',
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    );
    const scripts = record(json('package.json').scripts);
    assert.strictEqual(
      scripts['infra:deploy'],
      'alchemy deploy --yes --stage prod',
    );
    assert.strictEqual(
      scripts['infra:destroy'],
      'alchemy destroy --stage prod',
    );
  });
});

describe('deploy targets', () => {
  it('deploys sites and the API Worker to Cloudflare', () => {
    const source = run('cloudflare', 'local');
    assert.include(source, "Cloudflare.Website.Vite('Web'");
    assert.include(source, "Cloudflare.Website.Foldkit('Site'");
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
      Arr.map(tasks, (task) => [task.name, task.root, task.inputs]),
      Arr.map(['typecheck', 'oxlint:check', 'oxlint:fix'], (name) => [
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
    assert.include(source, "AWS.Website.Foldkit('Site'");
    assert.notInclude(source, 'Api');
    const { contribution } = contribute(alchemyInfra, withInfra('aws', 'aws'));
    assert.deepStrictEqual(contribution.tasks, []);
  });

  it('deploys a server-rendered Foldkit site to AWS as a server', () => {
    assert.include(run('aws', 'aws'), "output: 'server'");
    const spa = contribute(
      alchemyInfra,
      sampleConfig({
        apps: [{ name: 'site', kind: 'foldkit', rendering: 'spa' }],
        infra: { kind: 'alchemy', deploy: 'aws', state: 'aws' },
      }),
    ).text('alchemy.run.ts');
    assert.notInclude(spa, 'output:');
  });

  it("binds a Foldkit site's domain on Cloudflare", () => {
    const source = contribute(
      alchemyInfra,
      sampleConfig({
        apps: [{ name: 'site', kind: 'foldkit', domain: 'example.com' }],
        infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
      }),
    ).text('alchemy.run.ts');
    assert.include(source, "domain: host('example.com')");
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
      const imports = Arr.filter(Str.split(source, '\n'), (line) =>
        Str.startsWith('import * as')(line),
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
    const paths = Arr.map(files, (file) => file.path);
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
    infra: {
      kind: 'alchemy',
      deploy,
      state: deploy,
      ci: { repository: 'EthanShoeDev/sample' },
    },
    ...overrides,
  });

describe('credentials stack', () => {
  it.effect('mints a Cloudflare token and writes it to Actions secrets', () =>
    Effect.gen(function* () {
      const { contribution, files, byPath, text, json } = contribute(
        githubStack,
        withCi('cloudflare'),
      );
      assertStrategies(byPath, [['stacks/github.ts', 'seed']]);
      const stack = text('stacks/github.ts');
      assert.include(stack, "const owner = 'EthanShoeDev';");
      assert.include(stack, "const repository = 'sample';");
      assert.include(stack, "'sample-github'");
      assert.include(stack, 'state: Cloudflare.state()');
      assert.include(stack, 'Cloudflare.ApiToken.AccountApiToken(');
      for (const group of ['Workers Scripts Write', 'Secrets Store Write'])
        assert.include(stack, `'${group}'`);
      assert.include(stack, "name: 'CLOUDFLARE_API_TOKEN'");
      assert.include(stack, "name: 'CLOUDFLARE_ACCOUNT_ID'");
      assert.notInclude(stack, 'AWS');
      yield* assertSourcesParse(files);
      assertCatalogComplete(contribution);
      assert.strictEqual(
        record(json('package.json').scripts)['infra:github'],
        'APP_ENV=production varlock run -- alchemy deploy --config stacks/github.ts --yes --stage prod',
      );
    }),
  );

  it.effect('trusts only this repository through GitHub OIDC on AWS', () =>
    Effect.gen(function* () {
      const { files, text } = contribute(githubStack, withCi('aws'));
      const stack = text('stacks/github.ts');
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
      yield* assertSourcesParse(files);
    }),
  );

  it('forwards the Infisical credential by name, never by value', () => {
    const stack = contribute(githubStack, withCi('cloudflare')).text(
      'stacks/github.ts',
    );
    for (const name of [
      'INFISICAL_CLIENT_ID',
      'INFISICAL_CLIENT_SECRET',
      'INFISICAL_DOMAIN',
    ])
      assert.include(stack, `'${name}'`);
    assert.include(stack, 'Config.Redacted(name)');
    // Read before any resource, so an unset one fails first.
    const before = Str.split(stack, 'AccountApiToken(')[0] ?? '';
    assert.include(before, 'Config.Redacted');
    const plain = contribute(
      githubStack,
      withCi('cloudflare', { secrets: 'none' }),
    ).text('stacks/github.ts');
    assert.notInclude(plain, 'INFISICAL');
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

  it('makes knip treat the stack as an entry point', () => {
    const withStack = generate(withCi('cloudflare'));
    const knip = (files: typeof withStack.files) =>
      Arr.findFirst(files, (file) => file.path === 'knip.ts').pipe(
        Option.map(textOf),
        Option.getOrElse(() => ''),
      );
    assert.include(knip(withStack.files), "entry: ['*.ts', 'stacks/*.ts']");
    assert.include(
      knip(generate(withInfra('cloudflare', 'cloudflare')).files),
      "entry: ['*.ts'] }",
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
    assert.include(yml, 'alchemy provider check-env');
    assert.include(
      yml,
      'APP_ENV=production varlock run -- alchemy deploy --yes --stage prod',
    );
    assert.include(
      yml,
      `CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}`,
    );
    assert.include(yml, `INFISICAL_DOMAIN: \${{ secrets.INFISICAL_DOMAIN }}`);
    assert.notInclude(yml, 'id-token');
  });

  it('previews each pull request and destroys it on close, never prod', () => {
    const yml = workflow(withCi('cloudflare'));
    assert.include(yml, 'pull_request:\n    types: [closed]');
    assert.include(
      yml,
      "format('pr-{0}', github.event.workflow_run.pull_requests[0].number)",
    );
    assert.include(yml, 'varlock run -- alchemy deploy --yes --stage "$STAGE"');
    assert.include(
      yml,
      'varlock run -- alchemy destroy --yes --stage "$STAGE"',
    );
    assert.include(yml, 'cleanup never destroys prod');
    assert.include(yml, 'gh pr view');
    assert.include(yml, 'pull-requests: write');
  });

  it('deploys only prod without previews, through OIDC on AWS', () => {
    const yml = workflow(
      sampleConfig({
        apps,
        secrets: 'secretspec',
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
    assert.include(
      yml,
      'secretspec run --profile production -- bun run alchemy deploy --yes --stage prod',
    );
  });

  it('is absent without infra.ci', () => {
    const { files } = contribute(
      deployWorkflowGenerator,
      withInfra('cloudflare', 'cloudflare'),
    );
    assert.deepStrictEqual(files, []);
    assert.include(infraGenerators, deployWorkflowGenerator);
  });
});

describe('the app Stack with previews', () => {
  const site: App = { name: 'site', kind: 'foldkit', domain: 'sample.dev' };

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
        "stage === 'prod' ? domain : `${Str.replaceAll('_', '-')(stage)}.${domain}`",
      );
      assert.include(source, "domain: host('sample.dev')");
      assert.include(source, 'String as Str');
      yield* assertSourcesParse(files);
    }),
  );
});
