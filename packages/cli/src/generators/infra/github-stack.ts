import { Array as Arr, String as Str } from 'effect';

import type { ShoemakerConfig } from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import { catalogDeps, jsonMerge, seed } from '../shared.ts';
import { alchemyCommand, providersExpression } from './alchemy.ts';
import { type CiDeploy, ciDeploy, PROD_STAGE } from './target.ts';

// The credentials stack from alchemy's CI guide: deployed from a workstation,
// it mints the repository's deploy credentials and writes them to GitHub
// Actions. CI never runs it.
// https://alchemy.run/environments/ci/#the-github-stack
// https://alchemy.run/aws/tutorial/part-5/
export const GITHUB_STACK = 'stacks/github.ts';

// The secrets-store credential CI needs to read the app's secrets, copied
// from the deploying developer's environment (never a file).
export const INFISICAL_SECRETS = [
  'INFISICAL_CLIENT_ID',
  'INFISICAL_CLIENT_SECRET',
  'INFISICAL_DOMAIN',
];

// The permission groups alchemy's CI guide grants the deploy token. Secrets
// Store Write is there because Cloudflare.state() binds its token from the
// account's Secrets Store on each run.
const CLOUDFLARE_PERMISSIONS = [
  'Workers Scripts Write',
  'Workers KV Storage Write',
  'Workers R2 Storage Write',
  'D1 Write',
  'Queues Write',
  'Pages Write',
  'Account Settings Write',
  'Secrets Store Write',
  'Workers Tail Read',
];

const quoted = (values: ReadonlyArray<string>) =>
  Arr.join(
    Arr.map(values, (value) => `'${value}'`),
    ', ',
  );

// CI reads the app's secrets from Infisical with the same credential this
// machine uses, taken from the environment. They're read first, so an unset
// one fails before any resource is planned.
const infisicalStatements = (config: ShoemakerConfig) =>
  config.secrets === 'none'
    ? ''
    : `    const infisical = yield* Effect.forEach(
      [${quoted(INFISICAL_SECRETS)}],
      (name) => Effect.map(Config.Redacted(name), (value) => ({ name, value })),
      { concurrency: 'unbounded' },
    );
    for (const { name, value } of infisical) {
      yield* GitHub.Secret(name, { owner, repository, name, value });
    }
`;

const cloudflareBody = `    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
    // Drop groups this repo doesn't use; a missing one fails the first CI
    // deploy with a permission error.
    const token = yield* Cloudflare.ApiToken.AccountApiToken('DeployToken', {
      accountId,
      policies: [
        {
          effect: 'allow',
          permissionGroups: [${quoted(CLOUDFLARE_PERMISSIONS)}],
          resources: { [\`com.cloudflare.api.account.\${accountId}\`]: '*' },
        },
      ],
    });
    yield* GitHub.Secret('CloudflareApiToken', {
      owner,
      repository,
      name: 'CLOUDFLARE_API_TOKEN',
      value: token.value,
    });
    yield* GitHub.Secret('CloudflareAccountId', {
      owner,
      repository,
      name: 'CLOUDFLARE_ACCOUNT_ID',
      value: Redacted.make(accountId),
    });
    return { tokenId: token.tokenId };`;

const awsBody = `    const { region } = yield* yield* AWS.AWSEnvironment;
    // GitHub Actions signs in with a short-lived OIDC token, so no AWS key
    // is ever stored in GitHub. An account holds one provider per URL: if
    // another stack already made it, deploy once with \`--adopt\`.
    const oidc = yield* AWS.IAM.OpenIDConnectProvider('GitHubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIDList: ['sts.amazonaws.com'],
    });
    // Only this repository's workflows can assume the role. The guide grants
    // AdministratorAccess; replace it with a policy covering what the app
    // Stack deploys.
    const role = yield* AWS.IAM.Role('GitHubActionsRole', {
      assumeRolePolicyDocument: {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: { Federated: oidc.openIDConnectProviderArn },
            Action: ['sts:AssumeRoleWithWebIdentity'],
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
              },
              StringLike: {
                'token.actions.githubusercontent.com:sub': \`repo:\${owner}/\${repository}:*\`,
              },
            },
          },
        ],
      },
      managedPolicyArns: ['arn:aws:iam::aws:policy/AdministratorAccess'],
    });
    yield* GitHub.Variable('AwsRoleArn', {
      owner,
      repository,
      name: 'AWS_ROLE_ARN',
      value: role.roleArn,
    });
    yield* GitHub.Variable('AwsRegion', {
      owner,
      repository,
      name: 'AWS_REGION',
      value: region,
    });
    return { roleArn: role.roleArn };`;

const PROVIDER = {
  cloudflare: { name: 'Cloudflare', pkg: '@alchemy.run/cloudflare' },
  aws: { name: 'AWS', pkg: '@alchemy.run/aws' },
} as const;

export const githubStackSource = (
  config: ShoemakerConfig,
  deploy: CiDeploy,
) => {
  // The schema guarantees `owner/name`.
  const [owner, repository] = Str.split(deploy.ci.repository, '/');
  const cloud = PROVIDER[deploy.cloud];
  const state = PROVIDER[deploy.state];
  const imports = Arr.dedupe([
    `import * as ${cloud.name} from '${cloud.pkg}';`,
    `import * as ${state.name} from '${state.pkg}';`,
    "import * as GitHub from '@alchemy.run/github';",
    "import * as Alchemy from 'alchemy';",
  ]);
  const effect = [
    ...(config.secrets === 'none' ? [] : ['Config']),
    'Effect',
    'Layer',
    ...(deploy.cloud === 'cloudflare' ? ['Redacted'] : []),
  ];
  return `${Arr.join(imports, '\n')}
import { ${Arr.join(effect, ', ')} } from 'effect';

// The repository's deploy credentials, as alchemy's CI guide sets them up:
// https://alchemy.run/environments/ci/#the-github-stack
// Deploy it from a workstation with \`bun run infra:github\`, once and again to
// change the credentials; the deploy workflow never runs it. Its GitHub
// access is the alchemy profile's (\`alchemy profile edit --add GitHub\`, then
// \`gh auth login\` with the \`repo\` scope).${
    deploy.cloud === 'cloudflare'
      ? `
// The profile's Cloudflare login must be an API token with API Tokens Write
// (or the Global API Key): Cloudflare's OAuth scopes can't mint tokens.`
      : `
// The profile's AWS login needs IAM rights to create the OIDC provider and
// role.`
  }
const owner = '${owner}';
const repository = '${repository}';

export default Alchemy.Stack(
  '${config.name}-github',
  {
    providers: ${providersExpression([deploy.cloud, 'github'])},
    state: ${state.name}.state(),
  },
  Effect.gen(function* () {
${infisicalStatements(config)}${deploy.cloud === 'cloudflare' ? cloudflareBody : awsBody}
  }),
);
`;
};

export const githubStack = (ctx: GenContext): Contribution => {
  const deploy = ciDeploy(ctx.config);
  if (deploy === undefined) return {};
  // The CLI runs it from the root, like alchemy.run.ts.
  const devDependencies = Arr.dedupe([
    PROVIDER[deploy.cloud].pkg,
    PROVIDER[deploy.state].pkg,
    '@alchemy.run/github',
  ]);
  return {
    files: [
      seed(GITHUB_STACK, githubStackSource(ctx.config, deploy)),
      jsonMerge('package.json', {
        scripts: {
          'infra:github': alchemyCommand(
            ctx.config,
            `deploy --config ${GITHUB_STACK} --yes`,
            PROD_STAGE,
          ),
        },
        devDependencies: catalogDeps(devDependencies),
      }),
    ],
    catalog: devDependencies,
  };
};
