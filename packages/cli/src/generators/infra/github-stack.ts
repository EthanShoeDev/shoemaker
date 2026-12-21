import { Array, String } from 'effect';

import {
  isInfisicalProjectId,
  type ShoemakerConfig,
} from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import { catalogDeps, jsonMerge, seed } from '../shared.ts';
import {
  bindsDomain,
  postgresStateComment,
  POSTGRES_STATE_IMPORT,
  POSTGRES_STATE_PACKAGES,
  providersExpression,
  stateExpression,
  workstationCommand,
} from './alchemy.ts';
import { readsInfisical } from './infisical.ts';
import { type CiDeploy, ciDeploy, PROD_STAGE } from './target.ts';

// The credentials stack from alchemy's CI guide: deployed from a workstation,
// it mints the repository's deploy credentials and writes them to GitHub
// Actions. CI never runs it.
// https://alchemy.run/environments/ci/#the-github-stack
// https://alchemy.run/aws/tutorial/part-5/
export const GITHUB_STACK = 'infra/github.run.ts';

const FORMER_GITHUB_STACKS = ['infra/github.ts', 'stacks/github.ts'];

// The permission groups alchemy's CI guide grants the deploy token, split by
// who needs them. Every deploy needs the first: Secrets Store Write because
// Cloudflare.state() binds its token from the account's Secrets Store on
// each run. The rest serve only resources of their kind.
const CLOUDFLARE_DEPLOY_PERMISSIONS = [
  'Workers Scripts Write',
  'Account Settings Write',
  'Secrets Store Write',
  'Workers Tail Read',
];

const CLOUDFLARE_RESOURCE_PERMISSIONS = [
  'Workers KV Storage Write',
  'Workers R2 Storage Write',
  'D1 Write',
  'Queues Write',
  'Pages Write',
];

// A Worker's custom domain: alchemy finds the zone by name and attaches the
// hostname, which writes its DNS record. Account-owned tokens must nest zone
// resources under the account.
const CLOUDFLARE_DOMAIN_PERMISSIONS = [
  'Zone Read',
  'Workers Routes Write',
  'DNS Write',
];

const quoted = (values: ReadonlyArray<string>) =>
  Array.join(
    Array.map(values, (value) => `'${value}'`),
    ', ',
  );

// With a secrets manager, CI logs in to Infisical as a machine identity this
// stack creates, with GitHub's OIDC token: GitHub holds only the identity's
// ID and the instance's URL, never an Infisical credential. The identity
// trusts tokens whose \`repository\` claim is this repository's, which every
// workflow job here carries (deploys and preview cleanup alike) in either
// subject format GitHub issues. \`viewer\` reads the project and changes
// nothing.
// https://infisical.com/docs/documentation/platform/identities/oidc-auth/github
const infisicalStatements = `    const ci = yield* Infisical.ProjectIdentity('CiIdentity', {
      project,
      name: \`\${repository}-ci\`,
      roles: ['viewer'],
      oidcAuth: {
        oidcDiscoveryUrl: GITHUB_OIDC_ISSUER,
        boundIssuer: GITHUB_OIDC_ISSUER,
        boundAudiences: [\`https://github.com/\${owner}\`],
        boundClaims: { repository: \`\${owner}/\${repository}\` },
      },
    });

    yield* GitHub.Secrets({
      owner,
      repository,
      secrets: { INFISICAL_API_URL: infisicalUrl, INFISICAL_IDENTITY_ID: ci.id },
    });

`;

// The token and account ID go where CI reads them: Infisical's prod /ci
// folder (infra/infisical.ts loads it only in GitHub Actions), or Actions
// secrets without a secrets manager. Alchemy has no folder resource yet
// (alchemy-run/alchemy#2206); shoemaker-alchemy's stands in until it does.
const cloudflareCredentials = (infisical: boolean) =>
  infisical
    ? `    // Alchemy's Cloudflare provider reads these in CI, so they keep the
    // names it expects.
    const ciFolder = yield* ShoemakerInfisical.Folder('CiFolder', {
      project,
      environment: '${PROD_STAGE}',
      name: 'ci',
    });

    yield* Infisical.Secret('CiCloudflareApiToken', {
      project,
      environment: '${PROD_STAGE}',
      path: ciFolder.secretPath,
      name: 'CLOUDFLARE_API_TOKEN',
      value: token.value,
    });
    yield* Infisical.Secret('CiCloudflareAccountId', {
      project,
      environment: '${PROD_STAGE}',
      path: ciFolder.secretPath,
      name: 'CLOUDFLARE_ACCOUNT_ID',
      value: Redacted.make(accountId),
    });`
    : `    yield* GitHub.Secret('CloudflareApiToken', {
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
    });`;

const domainPolicy = `
        // The apps' custom domains, on every zone of the account. Replace
        // \`zone.*\` with \`zone.<zone id>\` to limit it to one zone.
        {
          effect: 'allow',
          permissionGroups: [${quoted(CLOUDFLARE_DOMAIN_PERMISSIONS)}],
          resources: {
            [\`com.cloudflare.api.account.\${accountId}\`]: {
              'com.cloudflare.api.account.zone.*': '*',
            },
          },
        },`;

const cloudflareBody = (
  infisical: boolean,
  domain: boolean,
) => `    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;

    const token = yield* Cloudflare.ApiToken.AccountApiToken('DeployToken', {
      accountId,
      policies: [
        {
          effect: 'allow',
          permissionGroups: [
            // Every deploy: the Workers, account settings, the state store's
            // Secrets Store token and log tailing.
            ${quoted(CLOUDFLARE_DEPLOY_PERMISSIONS)},
            // Only resources of these kinds added to the Stack by hand: drop
            // the ones it doesn't have. A missing one fails the first CI
            // deploy with a permission error.
            ${quoted(CLOUDFLARE_RESOURCE_PERMISSIONS)},
          ],
          resources: { [\`com.cloudflare.api.account.\${accountId}\`]: '*' },
        },${domain ? domainPolicy : ''}
      ],
    });

${cloudflareCredentials(infisical)}

${infisical ? infisicalStatements : ''}    return { tokenId: token.tokenId };`;

const awsBody = (
  infisical: boolean,
) => `    const { region } = yield* yield* AWS.AWSEnvironment;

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

${infisical ? infisicalStatements : ''}    return { roleArn: role.roleArn };`;

// With a secrets manager, the stack creates the repo's Infisical project at
// its slug, unless the config names a hand-made project by UUID. Alchemy has
// no project resource yet (alchemy-run/alchemy#2206); shoemaker-alchemy's
// stands in until it does.
const createsProject = (config: ShoemakerConfig) =>
  readsInfisical(config) &&
  !(
    config.infra.kind === 'alchemy' &&
    config.infra.infisicalProject !== undefined &&
    isInfisicalProjectId(config.infra.infisicalProject)
  );

// The project, or the /ci folder Cloudflare's credentials go in.
const usesShoemakerInfisical = (config: ShoemakerConfig, deploy: CiDeploy) =>
  createsProject(config) ||
  (readsInfisical(config) && deploy.cloud === 'cloudflare');

const SHOEMAKER_INFISICAL_PACKAGES = [
  'shoemaker-alchemy',
  '@distilled.cloud/infisical',
];

const readProject = (creates: boolean) =>
  creates
    ? `    // Read before anything changes, so a missing one fails first.
    const slug = yield* infisicalProject;
    const infisicalUrl = yield* Config.Redacted('INFISICAL_DOMAIN');

    // The project every stack reads its secrets from, at the configured
    // slug. Delete protection keeps \`alchemy destroy\` from taking every
    // secret with it. The profile's identity creates it and becomes its
    // admin, so it needs permission to create projects.
    const { id: project } = yield* ShoemakerInfisical.Project('Project', {
      slug,
      deleteProtection: true,
    });

`
    : `    // Read before anything changes, so a missing one fails first.
    const project = yield* infisicalProject;
    const infisicalUrl = yield* Config.Redacted('INFISICAL_DOMAIN');
`;

const PROVIDER = {
  cloudflare: { name: 'Cloudflare', pkg: '@alchemy.run/cloudflare' },
  aws: { name: 'AWS', pkg: '@alchemy.run/aws' },
} as const;

export const githubStackSource = (
  config: ShoemakerConfig,
  deploy: CiDeploy,
) => {
  // The schema guarantees `owner/name`.
  const [owner, repository] = String.split(deploy.ci.repository, '/');
  const cloud = PROVIDER[deploy.cloud];
  const postgres = deploy.state === 'postgres';
  const infisical = readsInfisical(config);
  const creates = createsProject(config);
  const shoemakerInfisical = usesShoemakerInfisical(config, deploy);

  const imports = Array.dedupe([
    `import * as ${cloud.name} from '${cloud.pkg}';`,
    deploy.state === 'postgres'
      ? POSTGRES_STATE_IMPORT
      : `import * as ${PROVIDER[deploy.state].name} from '${PROVIDER[deploy.state].pkg}';`,
    "import * as GitHub from '@alchemy.run/github';",
    ...(infisical
      ? ["import * as Infisical from '@alchemy.run/infisical';"]
      : []),
    "import * as Alchemy from 'alchemy';",
    ...(shoemakerInfisical
      ? ["import * as ShoemakerInfisical from 'shoemaker-alchemy/infisical';"]
      : []),
  ]);

  const effect = [
    ...(infisical || postgres ? ['Config'] : []),
    'Effect',
    'Layer',
    ...(deploy.cloud === 'cloudflare' ? ['Redacted'] : []),
  ];

  return `${Array.join(imports, '\n')}
import { ${Array.join(effect, ', ')} } from 'effect';
${
  infisical
    ? `
import { infisicalProject } from './infisical.ts';
import { infisicalGuard } from './infisical-guard.ts';`
    : ''
}
import { refuseOtherProfiles } from './profile.ts';

Effect.runSync(refuseOtherProfiles);

// The repository's deploy credentials, as alchemy's CI guide sets them up:
// https://alchemy.run/environments/ci/#the-github-stack
// Deploy it from a workstation with \`bun run infra:github\`, once and again to
// change the credentials; the deploy workflow never runs it. Its GitHub
// access is the alchemy profile's (\`alchemy profile edit --add GitHub\`, then
// \`gh auth login\` with the \`repo\` scope).${
    deploy.cloud === 'cloudflare'
      ? `
// The profile's Cloudflare login must be able to create API tokens: OAuth
// with the "Account API Token Provisioning" scope (All Scopes, or Custom
// Scopes with it ticked; Basic Scopes leave it out), or an API token with
// API Tokens Write. Without it, DeployToken fails with "Unauthorized to
// access requested resource": re-authorize with
// \`bunx alchemy profile edit --reconfigure Cloudflare\`.`
      : `
// The profile's AWS login needs IAM rights to create the OIDC provider and
// role.`
  }${
    postgres
      ? `
// Its state is in Postgres at STATE_DATABASE_URL, which \`bun run infra:github\`
// reads from your shell: this stack may create the Infisical project, so it
// reads no values from it. Export it for that one command.`
      : ''
  }
const owner = '${owner}';
const repository = '${repository}';${
    infisical
      ? `
const GITHUB_OIDC_ISSUER = 'https://token.actions.githubusercontent.com';`
      : ''
  }

export default Alchemy.Stack(
  '${config.name}-github',
  {
    providers: ${providersExpression(
      [deploy.cloud, 'github'],
      [
        ...(infisical ? ['Infisical.providers()'] : []),
        ...(shoemakerInfisical ? ['ShoemakerInfisical.providers()'] : []),
      ],
    )},
${postgres ? postgresStateComment(infisical) : ''}    state: ${stateExpression(deploy.state)},${infisical ? '\n    // Checks the Infisical login goes to INFISICAL_DOMAIN.\n    secrets: [infisicalGuard],' : ''}
  },
  Effect.gen(function* () {
${infisical ? readProject(creates) : ''}${deploy.cloud === 'cloudflare' ? cloudflareBody(infisical, bindsDomain(config)) : awsBody(infisical)}
  }),
);
`;
};

export const githubStack = (ctx: GenContext): Contribution => {
  const deploy = ciDeploy(ctx.config);

  if (deploy === undefined) return {};

  // The CLI runs it from the root, like alchemy.run.ts.
  const devDependencies = Array.dedupe([
    PROVIDER[deploy.cloud].pkg,
    ...(deploy.state === 'postgres'
      ? POSTGRES_STATE_PACKAGES
      : [PROVIDER[deploy.state].pkg]),
    '@alchemy.run/github',
    ...(readsInfisical(ctx.config) ? ['@alchemy.run/infisical'] : []),
    ...(usesShoemakerInfisical(ctx.config, deploy)
      ? SHOEMAKER_INFISICAL_PACKAGES
      : []),
  ]);

  return {
    files: [
      seed(
        GITHUB_STACK,
        githubStackSource(ctx.config, deploy),
        FORMER_GITHUB_STACKS,
      ),
      jsonMerge('package.json', {
        scripts: {
          'infra:github': workstationCommand(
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
