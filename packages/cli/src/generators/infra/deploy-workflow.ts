import { Array as Arr } from 'effect';

import type { ShoemakerConfig } from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import { owned } from '../shared.ts';
import { alchemyCommand } from './alchemy.ts';
import { INFISICAL_SECRETS } from './github-stack.ts';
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
const credentialsEnv = (config: ShoemakerConfig, deploy: CiDeploy) => {
  const keys = [
    ...(deploy.cloud === 'cloudflare'
      ? ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']
      : []),
    ...(config.secrets === 'none' ? [] : INFISICAL_SECRETS),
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

const permissions = (deploy: CiDeploy, comments: boolean) =>
  Arr.join(
    [
      '    permissions:',
      '      contents: read',
      ...(comments ? ['      pull-requests: write'] : []),
      ...(deploy.cloud === 'aws' ? ['      id-token: write'] : []),
    ],
    '\n',
  );

// The repo's CLIs (alchemy, varlock) for the plain shell steps after it.
const binPath = (
  gate: string,
) => `      - name: Put node_modules/.bin on PATH${gate}
        run: echo "$PWD/node_modules/.bin" >> "$GITHUB_PATH"
`;

// The stage's secrets profile follows the stage: production for prod, the
// development values for a preview.
const deployCommand = (config: ShoemakerConfig, previews: boolean) =>
  previews
    ? `|
          if [ "$STAGE" = ${PROD_STAGE} ]; then
            ${alchemyCommand(config, 'deploy --yes', PROD_STAGE)}
          else
            ${alchemyCommand(config, 'deploy --yes', '"$STAGE"')}
          fi`
    : alchemyCommand(config, 'deploy --yes', PROD_STAGE);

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
${permissions(deploy, previews)}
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
        run: alchemy provider check-env
${env}
      - name: Deploy${gate}
        run: ${deployCommand(config, previews)}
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
${permissions(deploy, false)}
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
        run: ${alchemyCommand(config, 'destroy --yes', '"$STAGE"')}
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
