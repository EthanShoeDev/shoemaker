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
`infra.ci` in `shoemaker.config.ts` SHALL turn on CI deploys. It names the GitHub repository (`owner/name`) and sets `previews`, which defaults to on. Config validation SHALL reject `infra.ci` unless the deploy target is a cloud and the state store is remote. With `ci: 'github'`, sync SHALL also write the deploy workflow. Without it, sync SHALL write the credentials stack and its `infra:github` script, and leave deploying to the repo's own workflows.

#### Scenario: Local state is rejected
- **WHEN** a config sets `infra.ci` with `state: 'local'`
- **THEN** sync fails with a message that CI deploys need a remote state store

#### Scenario: No CI, no deploy files
- **WHEN** a config has alchemy infra without `infra.ci`
- **THEN** sync writes no `stacks/github.ts`, no deploy workflow and no `infra:github` script

#### Scenario: The repo's own CI
- **WHEN** a config sets `infra.ci` with `ci: 'none'`
- **THEN** sync writes `stacks/github.ts` and `stacks/infisical.ts`, and no deploy or CI workflow

### Requirement: Credentials stack for Cloudflare
With `infra.ci` and deploy target `cloudflare`, sync SHALL write a starter `stacks/github.ts`. It mints an account API token scoped to the permission groups alchemy's CI guide lists. With a secrets manager, it declares the Infisical project's `prod` folder `/ci` and writes the token and the account ID into it as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Without one, it writes them as Actions secrets of the same names.

#### Scenario: Cloudflare credentials stack
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'infisical'`
- **THEN** `stacks/github.ts` declares the token and the `/ci` folder, writes both values into that folder in Infisical `prod`, declares no Cloudflare Actions secret, and the repo typechecks

#### Scenario: A hand-made project
- **WHEN** `infra.infisicalProject` is a project UUID
- **THEN** `stacks/github.ts` creates no project but still declares the `/ci` folder in it

#### Scenario: No secrets manager
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'none'`
- **THEN** `stacks/github.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets on the configured repository

### Requirement: Credentials stack for AWS
With `infra.ci` and deploy target `aws`, the starter `stacks/github.ts` SHALL create GitHub's OIDC identity provider and a role that only the configured repository's workflows can assume. It writes the role ARN and region as the Actions variables `AWS_ROLE_ARN` and `AWS_REGION`.

#### Scenario: AWS credentials stack
- **WHEN** sync generates an AWS repo with `infra.ci`
- **THEN** `stacks/github.ts` declares the OIDC provider, a role whose trust is limited to `repo:<owner>/<name>:*`, and both variables, and the repo typechecks

### Requirement: Credentials stack creates the CI Infisical identity
With `infra.ci` and a secrets manager, the credentials stack SHALL create an Infisical machine identity in the configured project. The identity SHALL have only the `viewer` role and OIDC auth that trusts GitHub's tokens from the configured repository's workflows. The stack SHALL write its ID as `INFISICAL_IDENTITY_ID`, and `INFISICAL_DOMAIN` from the developer's environment as `INFISICAL_API_URL`, both as Actions secrets. It SHALL NOT write any Infisical client credential.

#### Scenario: Credentials stack deployed
- **WHEN** a developer with `INFISICAL_DOMAIN` set runs `bun run infra:github`
- **THEN** Infisical has an identity trusting only this repository's workflows, and the repository has the secrets `INFISICAL_IDENTITY_ID` and `INFISICAL_API_URL` and no `INFISICAL_CLIENT_ID` or `INFISICAL_CLIENT_SECRET`

#### Scenario: Domain unset
- **WHEN** a developer runs `bun run infra:github` without `INFISICAL_DOMAIN` set
- **THEN** the deploy fails naming the missing variable, before any resource changes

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
The deploy workflow SHALL hand alchemy its credentials only through environment variables (Actions secrets, variables and OIDC) and, with a secrets manager, through the Infisical environment those unlock. Before deploying, it SHALL check that the credentials it passes as variables are present: Infisical's (with a secrets manager), GitHub's, and the cloud's when they are not loaded from Infisical.

#### Scenario: Missing secret fails early
- **WHEN** `INFISICAL_IDENTITY_ID` is not set on a repository with a secrets manager
- **THEN** the deploy job fails at the preflight check with the missing variable named, before any resource changes

#### Scenario: Cloudflare credentials from Infisical
- **WHEN** a Cloudflare repo with a secrets manager deploys from CI
- **THEN** the preflight does not ask for `CLOUDFLARE_API_TOKEN`, and alchemy reads it from Infisical `prod` `/ci`

### Requirement: Every Alchemy package comes from one release
The versions shoemaker emits SHALL pin `alchemy` and every `@alchemy.run/*` package to one npm release, and the `@distilled.cloud/*` SDKs they use to the one release of theirs that Alchemy pins. A generated repo SHALL hold each one it installs to those versions in its root catalog and `overrides`, whether a generator installs it or the repo added it. The version updater SHALL move each family together.

#### Scenario: One copy installed
- **WHEN** a generated repo with alchemy infra installs its dependencies
- **THEN** every `alchemy` / `@alchemy.run/*` package in its lockfile resolves to the same release, once

#### Scenario: A package the repo added
- **WHEN** a workspace package depends on `@alchemy.run/sql`, which no generator installs, and the repo syncs
- **THEN** the root catalog and `overrides` hold `@alchemy.run/sql` to the same release as `alchemy`

#### Scenario: Weekly update
- **WHEN** the version updater runs after Alchemy publishes a release
- **THEN** every Alchemy pin moves to it, and none stays behind

### Requirement: Deploy jobs request an OIDC token
When the repo sets `secrets: 'infisical'`, every deploy and cleanup job SHALL have `id-token: write`, whatever the cloud.

#### Scenario: Cloudflare deploy job
- **WHEN** sync generates the deploy workflow for a Cloudflare repo with `secrets: 'infisical'`
- **THEN** the deploy and cleanup jobs' permissions include `id-token: write`

### Requirement: The deploy token covers custom domains
When the Cloudflare credentials stack is generated and some app binds a `domain`, the token it mints SHALL also grant Zone Read, Workers Routes Write and DNS Write on the account's zones, nested under the account's resource. Without a bound domain it SHALL grant nothing on zones.

#### Scenario: An app with a custom domain
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and an Effect UI or Foldkit app with `domain: 'sample.dev'`
- **THEN** the token in `stacks/github.ts` has a second policy granting Zone Read, Workers Routes Write and DNS Write on `com.cloudflare.api.account.zone.*`, nested under the account's resource, and the repo typechecks

#### Scenario: No custom domain
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and no app sets `domain`
- **THEN** the token has only the account policy and grants nothing on zones

### Requirement: The credentials stack states the Cloudflare login it needs
The Cloudflare `stacks/github.ts` and README SHALL say that the profile running `infra:github` needs either Cloudflare OAuth with the "Account API Token Provisioning" scope (All Scopes, or Custom with it ticked) or an API token with API Tokens Write. They SHALL name the command that re-authorizes the profile, and SHALL NOT claim OAuth cannot mint tokens.

#### Scenario: A profile on Basic OAuth scopes
- **WHEN** a developer reads the generated `stacks/github.ts` after `infra:github` fails with "Unauthorized to access requested resource" on `AccountApiToken`
- **THEN** its header comment names the missing scope and `bunx alchemy profile edit --reconfigure Cloudflare` as the fix

### Requirement: The deploy token's permission groups are explained
The Cloudflare `stacks/github.ts` SHALL say which of the token's permission groups a generated Worker site needs and which only serve resources the repo adds by hand, so a developer can trim the token without failing a deploy.

#### Scenario: Trimming the token
- **WHEN** a developer reads the token's policy in `stacks/github.ts`
- **THEN** a comment marks Workers Scripts, Account Settings, Secrets Store and Workers Tail as needed by every deploy, and KV, R2, D1, Queues and Pages as needed only by resources of those kinds
