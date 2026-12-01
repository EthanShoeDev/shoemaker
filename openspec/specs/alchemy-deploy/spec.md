# alchemy-deploy Specification

## Purpose

Defines how a generated repo deploys its alchemy stacks. Locally, the root scripts target fixed stages and deploy without a second confirmation. From GitHub Actions it follows alchemy's CI guide: a credentials stack, a gated deploy workflow and optional per-PR preview stages.

## Requirements

### Requirement: Local infra scripts target fixed stages
The root `infra:deploy`, `infra:plan` and `infra:destroy` scripts SHALL target stage `prod`, and `infra:dev` SHALL target stage `dev`. No script SHALL fall back to alchemy's per-user default stage. Any other stage stays reachable through the plain `alchemy` CLI.

#### Scenario: Deploy from a laptop
- **WHEN** a developer runs `bun run infra:deploy`
- **THEN** alchemy deploys stage `prod`, not `live_<user>`

#### Scenario: Dev session
- **WHEN** a developer runs `bun run infra:dev`
- **THEN** alchemy runs stage `dev`, not `dev_<user>`

### Requirement: Deploy does not ask twice
`infra:deploy` SHALL deploy without an interactive confirmation. `infra:destroy` SHALL keep alchemy's confirmation.

#### Scenario: Deploy runs straight through
- **WHEN** a developer runs `bun run infra:deploy` in an interactive terminal
- **THEN** alchemy applies the plan without prompting

#### Scenario: Destroy still asks
- **WHEN** a developer runs `bun run infra:destroy`
- **THEN** alchemy asks for confirmation before deleting anything

### Requirement: CI deploy is opt-in and validated
`infra.ci` in `shoemaker.config.ts` SHALL turn on CI deploys. It names the GitHub repository (`owner/name`) and sets `previews`, which defaults to on. Config validation SHALL reject `infra.ci` unless `ci` is `github`, the deploy target is a cloud and the state store is remote.

#### Scenario: Local state is rejected
- **WHEN** a config sets `infra.ci` with `state: 'local'`
- **THEN** sync fails with a message that CI deploys need a remote state store

#### Scenario: No CI, no deploy files
- **WHEN** a config has alchemy infra without `infra.ci`
- **THEN** sync writes no `stacks/github.ts`, no deploy workflow and no `infra:github` script

### Requirement: Credentials stack for Cloudflare
With `infra.ci` and deploy target `cloudflare`, sync SHALL write a starter `stacks/github.ts`. It mints an account API token scoped to the permission groups alchemy's CI guide lists, and writes it and the account ID as the Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

#### Scenario: Cloudflare credentials stack
- **WHEN** sync generates a Cloudflare repo with `infra.ci`
- **THEN** `stacks/github.ts` declares the token and both secrets on the configured repository, and the repo typechecks

### Requirement: Credentials stack for AWS
With `infra.ci` and deploy target `aws`, the starter `stacks/github.ts` SHALL create GitHub's OIDC identity provider and a role that only the configured repository's workflows can assume. It writes the role ARN and region as the Actions variables `AWS_ROLE_ARN` and `AWS_REGION`.

#### Scenario: AWS credentials stack
- **WHEN** sync generates an AWS repo with `infra.ci`
- **THEN** `stacks/github.ts` declares the OIDC provider, a role whose trust is limited to `repo:<owner>/<name>:*`, and both variables, and the repo typechecks

### Requirement: Credentials stack forwards the secrets-store credential
When the repo uses a secrets manager, the credentials stack SHALL copy `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET` and `INFISICAL_DOMAIN` from the deploying developer's environment into Actions secrets of the same names. No value SHALL be written into the repo. The stack SHALL fail before changing anything if one is unset.

#### Scenario: Missing credential
- **WHEN** a developer runs `bun run infra:github` without `INFISICAL_CLIENT_SECRET` set
- **THEN** the deploy fails naming the missing variable, and no secret is written

### Requirement: The credentials stack deploys from a workstation at a fixed stage
`bun run infra:github` SHALL deploy `stacks/github.ts` at stage `prod`, without a second confirmation, using the developer's alchemy profile. The deploy workflow SHALL NOT run it.

#### Scenario: Two machines share one token
- **WHEN** the same developer runs `bun run infra:github` from two different machines
- **THEN** both runs update the same stage's token and secrets instead of each creating its own

### Requirement: Production deploys after CI passes
The deploy workflow SHALL deploy stage `prod` only after the CI workflow succeeds for a push to the default branch. It SHALL deploy without a prompt, never cancel a deploy in progress, and serialize deploys of the same stage.

#### Scenario: Green main deploys
- **WHEN** CI succeeds on a push to main
- **THEN** the deploy workflow deploys that commit to stage `prod`

#### Scenario: Red main does not deploy
- **WHEN** CI fails on a push to main
- **THEN** nothing is deployed

### Requirement: Pull request previews
With `infra.ci.previews` on, a same-repository pull request whose CI passes SHALL deploy stage `pr-<number>`. The deploy SHALL keep one comment on the pull request up to date with the stage's URLs. Closing or merging the pull request SHALL destroy that stage. The cleanup SHALL refuse to destroy `prod`.

#### Scenario: Preview deploy
- **WHEN** CI passes on pull request 42 from a branch in the same repository
- **THEN** stage `pr-42` is deployed and the pull request carries one comment with its URLs

#### Scenario: Preview cleanup
- **WHEN** pull request 42 is merged or closed
- **THEN** stage `pr-42` is destroyed

#### Scenario: Forks get no preview
- **WHEN** CI passes on a pull request from a fork
- **THEN** no deploy runs and no secret is exposed to the fork's code

#### Scenario: Previews off
- **WHEN** `infra.ci.previews` is `false`
- **THEN** the deploy workflow deploys only `prod` and has no cleanup job

### Requirement: Custom domains are per stage
A custom domain configured on an app SHALL be bound as-is only on stage `prod`. Every other stage SHALL bind `<stage>.<domain>`, with underscores in the stage name replaced by hyphens. No preview stage then contends for production's hostname.

#### Scenario: Production keeps the domain
- **WHEN** a Foldkit app with `domain: 'sample.dev'` deploys to stage `prod`
- **THEN** it is served on `sample.dev`

#### Scenario: Preview gets a subdomain
- **WHEN** the same app deploys to stage `pr-42`
- **THEN** it is served on `pr-42.sample.dev`, and `sample.dev` stays bound to production

### Requirement: CI credentials come from the environment only
The deploy workflow SHALL pass credentials to alchemy only through environment variables, from Actions secrets, variables and OIDC. It SHALL check that each registered provider's credentials are present before deploying.

#### Scenario: Missing secret fails early
- **WHEN** `CLOUDFLARE_API_TOKEN` is not set on the repository
- **THEN** the deploy job fails at the preflight check with the missing variable named, before any resource changes
