import { Array as Arr } from 'effect';

import type { ShoemakerConfig } from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import { owned } from '../shared.ts';
import { alchemyCommand } from './alchemy.ts';
import { readsInfisical } from './infisical.ts';
import { type CiDeploy, ciDeploy, PROD_STAGE, previewsOn } from './target.ts';

// The deploy workflow from alchemy's CI guide, gated on CI: it runs when the
// CI workflow finishes rather than on the push itself.
// https://alchemy.run/environments/ci/
// https://alchemy.run/aws/tutorial/part-5/

const RUN = 'github.event.workflow_run';

// Expressions over the CI run that triggered a deploy.
const IS_PR = `${RUN}.event == 'pull_request'`;
const PR_NUMBER = `${RUN}.pull_requests[0].number`;
const RUN_STAGE = `${IS_PR} && format('pr-{0}', ${PR_NUMBER}) || '${PROD_STAGE}'`;

// Credentials reach alchemy only as environment variables (with CI=true it
// reads no profile), on the steps that need them rather than the whole job.
// With a secrets manager the job holds only what opens Infisical: alchemy
// logs in with GitHub's OIDC token as INFISICAL_IDENTITY_ID, and the Stack
// loads the Cloudflare credentials from there (stacks/infisical.ts).
const credentialsEnv = (config: ShoemakerConfig, deploy: CiDeploy) => {
  const infisical = readsInfisical(config);
  const keys = [
    ...(deploy.cloud === 'cloudflare' && !infisical
      ? ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']
      : []),
    ...(infisical ? ['INFISICAL_API_URL', 'INFISICAL_IDENTITY_ID'] : []),
  ];
  return Arr.join(
    [
      '        env:',
      ...Arr.map(keys, (key) => `          ${key}: \${{ secrets.${key} }}`),
      // GitHub's provider reads it; previews post their URLs with it.
      `          GITHUB_TOKEN: \${{ github.token }}`,
    ],
    '\n',
  );
};

// \`check-env\` sees only the job's environment, not the Stack's secrets, so
// with Infisical it checks what opens it (and GitHub's, and AWS's from the
// role step), not the Cloudflare credentials Infisical holds.
const preflight = (config: ShoemakerConfig, deploy: CiDeploy) =>
  readsInfisical(config)
    ? `alchemy provider check-env Infisical GitHub${deploy.cloud === 'aws' ? ' AWS' : ''}`
    : 'alchemy provider check-env';

// OIDC: GitHub Actions trades its token for the role stacks/github.ts made,
// so no AWS key is stored.
const awsSteps = (deploy: CiDeploy, gate: string) =>
  deploy.cloud === 'aws'
    ? `      - uses: aws-actions/configure-aws-credentials@v4${gate}
        with:
          role-to-assume: \${{ vars.AWS_ROLE_ARN }}
          aws-region: \${{ vars.AWS_REGION }}
`
    : '';

// id-token: write lets a job request GitHub's OIDC token, which the AWS role
// and the Infisical identity both log in with.
const permissions = (
  config: ShoemakerConfig,
  deploy: CiDeploy,
  comments: boolean,
) =>
  Arr.join(
    [
      '    permissions:',
      '      contents: read',
      ...(comments ? ['      pull-requests: write'] : []),
      ...(deploy.cloud === 'aws' || readsInfisical(config)
        ? ['      id-token: write']
        : []),
    ],
    '\n',
  );

// The repo's CLI (alchemy) for the plain shell steps after it.
const binPath = (
  gate: string,
) => `      - name: Put node_modules/.bin on PATH${gate}
        run: echo "$PWD/node_modules/.bin" >> "$GITHUB_PATH"
`;

// The job's STAGE: prod, or a preview's pr-<n>. The Stack picks each stage's
// Infisical environment itself.
const deployCommand = (previews: boolean) =>
  alchemyCommand('deploy --yes', previews ? '"$STAGE"' : PROD_STAGE);

const deployJob = (config: ShoemakerConfig, deploy: CiDeploy) => {
  const previews = previewsOn(deploy.ci);
  // A workflow_run job holds the repository's secrets, so only CI runs on
  // this repository's own commits deploy: never a fork's.
  const trigger = previews
    ? `(${IS_PR} && ${PR_NUMBER}) ||
      (${RUN}.event == 'push' && ${RUN}.head_branch == github.event.repository.default_branch)`
    : `${RUN}.event == 'push' && ${RUN}.head_branch == github.event.repository.default_branch`;
  const env = credentialsEnv(config, deploy);
  const open = previews
    ? `      # A pull request closed while its CI ran was already cleaned up.
      - name: Pull request still open
        id: pr
        if: ${IS_PR}
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          state=$(gh pr view "\${{ ${PR_NUMBER} }}" --repo "$GITHUB_REPOSITORY" --json state --jq .state)
          echo "open=$([ "$state" = OPEN ] && echo true || echo false)" >> "$GITHUB_OUTPUT"
          echo "PULL_REQUEST=\${{ ${PR_NUMBER} }}" >> "$GITHUB_ENV"
`
    : '';
  const gate = previews ? "\n        if: steps.pr.outputs.open != 'false'" : '';
  const stage = previews ? `\${{ ${RUN_STAGE} }}` : PROD_STAGE;
  return `  deploy:
    if: >-
      github.event_name == 'workflow_run' &&
      ${RUN}.conclusion == 'success' &&
      ${RUN}.head_repository.full_name == github.repository &&
      (${trigger})
    runs-on: ubuntu-latest
    timeout-minutes: 30
${permissions(config, deploy, previews)}
    # One deploy per stage at a time, and never cancelled partway.
    concurrency:
      group: deploy-${stage}
      cancel-in-progress: false
    env:
      STAGE: ${stage}
    steps:
      - uses: actions/checkout@v7
        with:
          ref: \${{ ${RUN}.head_sha }}
${open}      - uses: ./.github/actions/setup${gate}
${binPath(gate)}${awsSteps(deploy, gate)}      - name: Check credentials${gate}
        run: ${preflight(config, deploy)}
${env}
      - name: Deploy${gate}
        run: ${deployCommand(previews)}
${env}
`;
};

const cleanupJob = (config: ShoemakerConfig, deploy: CiDeploy) => `
  # Closing or merging a pull request destroys its preview stage.
  cleanup:
    if: >-
      github.event_name == 'pull_request' &&
      github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 30
${permissions(config, deploy, false)}
    concurrency:
      group: deploy-pr-\${{ github.event.number }}
      cancel-in-progress: false
    env:
      STAGE: pr-\${{ github.event.number }}
    steps:
      - name: Refuse to destroy ${PROD_STAGE}
        run: |
          if [ "$STAGE" = ${PROD_STAGE} ]; then
            echo "::error::cleanup never destroys ${PROD_STAGE}"
            exit 1
          fi
      # The pull request's merge ref is gone once it closes.
      - uses: actions/checkout@v7
        with:
          ref: \${{ github.event.pull_request.base.ref }}
      - uses: ./.github/actions/setup
${binPath('')}${awsSteps(deploy, '')}      - name: Destroy
        run: ${alchemyCommand('destroy --yes', '"$STAGE"')}
${credentialsEnv(config, deploy)}
`;

const deployWorkflow = (config: ShoemakerConfig, deploy: CiDeploy) => {
  const previews = previewsOn(deploy.ci);
  return `name: Deploy

# Deploys the app Stack once CI passes: a push to the default branch deploys
# stage ${PROD_STAGE}.${
    previews
      ? ` A pull request from this repository deploys pr-<number>,
# and closing it destroys that stage.`
      : ''
  } Credentials are the repository's Actions
# secrets and variables, which stacks/github.ts writes (\`bun run infra:github\`).
on:
  workflow_run:
    workflows: [CI]
    types: [completed]${
      previews
        ? `
  pull_request:
    types: [closed]`
        : ''
    }

permissions:
  contents: read

jobs:
${deployJob(config, deploy)}${previews ? cleanupJob(config, deploy) : ''}`;
};

// It runs on the setup action `ci: 'github'` writes; a repo with its own CI
// deploys from its own workflow, with what stacks/github.ts writes.
export const deployWorkflowGenerator = (ctx: GenContext): Contribution => {
  const deploy = ciDeploy(ctx.config);
  return deploy === undefined || ctx.config.ci !== 'github'
    ? {}
    : {
        files: [
          owned(
            '.github/workflows/deploy.yml',
            deployWorkflow(ctx.config, deploy),
          ),
        ],
      };
};
