# Spec Delta

## MODIFIED Requirements

### Requirement: CI deploy is opt-in and validated
`infra.ci` in `shoemaker.config.ts` SHALL turn on CI deploys. It names the GitHub repository (`owner/name`) and sets `previews`, which defaults to on. Config validation SHALL reject `infra.ci` unless the deploy target is a cloud and the state store is remote. With `ci: 'github'`, sync SHALL also write the deploy workflow. Without it, sync SHALL write the credentials stack and its `infra:github` script, and leave deploying to the repo's own workflows.

#### Scenario: Local state is rejected
- **WHEN** a config sets `infra.ci` with `state: 'local'`
- **THEN** sync fails with a message that CI deploys need a remote state store

#### Scenario: No CI, no deploy files
- **WHEN** a config has alchemy infra without `infra.ci`
- **THEN** sync writes no `infra/github.ts`, no deploy workflow and no `infra:github` script

#### Scenario: The repo's own CI
- **WHEN** a config sets `infra.ci` with `ci: 'none'`
- **THEN** sync writes `infra/github.ts` and `infra/infisical.ts`, and no deploy or CI workflow

### Requirement: Credentials stack for Cloudflare
With `infra.ci` and deploy target `cloudflare`, sync SHALL write a starter `infra/github.ts`. It mints an account API token scoped to the permission groups alchemy's CI guide lists. With a secrets manager, it declares the Infisical project's `prod` folder `/ci` and writes the token and the account ID into it as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Without one, it writes them as Actions secrets of the same names.

#### Scenario: Cloudflare credentials stack
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'infisical'`
- **THEN** `infra/github.ts` declares the token and the `/ci` folder, writes both values into that folder in Infisical `prod`, declares no Cloudflare Actions secret, and the repo typechecks

#### Scenario: A hand-made project
- **WHEN** `infra.infisicalProject` is a project UUID
- **THEN** `infra/github.ts` creates no project but still declares the `/ci` folder in it

#### Scenario: No secrets manager
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'none'`
- **THEN** `infra/github.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets on the configured repository

### Requirement: Credentials stack for AWS
With `infra.ci` and deploy target `aws`, the starter `infra/github.ts` SHALL create GitHub's OIDC identity provider and a role that only the configured repository's workflows can assume. It writes the role ARN and region as the Actions variables `AWS_ROLE_ARN` and `AWS_REGION`.

#### Scenario: AWS credentials stack
- **WHEN** sync generates an AWS repo with `infra.ci`
- **THEN** `infra/github.ts` declares the OIDC provider, a role whose trust is limited to `repo:<owner>/<name>:*`, and both variables, and the repo typechecks

### Requirement: The credentials stack deploys from a workstation at a fixed stage
`bun run infra:github` SHALL deploy `infra/github.ts` at stage `prod`, without a second confirmation, using the developer's alchemy profile. The deploy workflow SHALL NOT run it.

#### Scenario: Two machines share one token
- **WHEN** the same developer runs `bun run infra:github` from two different machines
- **THEN** both runs update the same stage's token and secrets instead of each creating its own

### Requirement: The deploy token covers custom domains
When the Cloudflare credentials stack is generated and some app binds a `domain`, the token it mints SHALL also grant Zone Read, Workers Routes Write and DNS Write on the account's zones, nested under the account's resource. Without a bound domain it SHALL grant nothing on zones.

#### Scenario: An app with a custom domain
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and an Effect UI app with `domain: 'sample.dev'`
- **THEN** the token in `infra/github.ts` has a second policy granting Zone Read, Workers Routes Write and DNS Write on `com.cloudflare.api.account.zone.*`, nested under the account's resource, and the repo typechecks

#### Scenario: No custom domain
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and no app sets `domain`
- **THEN** the token has only the account policy and grants nothing on zones

### Requirement: The credentials stack states the Cloudflare login it needs
The Cloudflare `infra/github.ts` and README SHALL say that the profile running `infra:github` needs either Cloudflare OAuth with the "Account API Token Provisioning" scope (All Scopes, or Custom with it ticked) or an API token with API Tokens Write. They SHALL name the command that re-authorizes the profile, and SHALL NOT claim OAuth cannot mint tokens.

#### Scenario: A profile on Basic OAuth scopes
- **WHEN** a developer reads the generated `infra/github.ts` after `infra:github` fails with "Unauthorized to access requested resource" on `AccountApiToken`
- **THEN** its header comment names the missing scope and `bunx alchemy profile edit --reconfigure Cloudflare` as the fix

### Requirement: The deploy token's permission groups are explained
The Cloudflare `infra/github.ts` SHALL say which of the token's permission groups a generated Worker site needs and which only serve resources the repo adds by hand, so a developer can trim the token without failing a deploy.

#### Scenario: Trimming the token
- **WHEN** a developer reads the token's policy in `infra/github.ts`
- **THEN** a comment marks Workers Scripts, Account Settings, Secrets Store and Workers Tail as needed by every deploy, and KV, R2, D1, Queues and Pages as needed only by resources of those kinds

## ADDED Requirements

### Requirement: Stack files live in infra/
Every stack file sync generates outside `alchemy.run.ts` SHALL live in `infra/` (`infra/infisical.ts`, `infra/infisical-guard.ts`, `infra/github.ts`), and every generated script, check, config and doc SHALL name that folder. `alchemy.run.ts` SHALL stay at the root, where the Alchemy CLI reads it. `shoemaker doctor` SHALL fail while a `stacks/` folder exists, pointing to the changeset's migration steps.

#### Scenario: New repo
- **WHEN** sync generates a repo with `infra.ci` and `secrets: 'infisical'`
- **THEN** the stack files are in `infra/`, `infra:github` deploys `infra/github.ts`, `alchemy.run.ts` imports `./infra/infisical.ts`, and there is no `stacks/` folder

#### Scenario: Repo made by an older shoemaker
- **WHEN** a repo with `stacks/` syncs to this version
- **THEN** sync writes the owned `infra/infisical.ts` and `infra/infisical-guard.ts`, reports the `stacks/` copies as orphans, and doctor fails naming `stacks/` until the migration steps move `stacks/github.ts` and the `alchemy.run.ts` import

### Requirement: Postgres state
`infra.state` SHALL accept `'postgres'`, a remote store. With it, the generated stack SHALL keep state with Alchemy's own Postgres state store, reading its connection URL as `STATE_DATABASE_URL` from the stack's `secrets`. Sync SHALL add that store's packages at the Alchemy and Effect releases, and no cloud provider for state. A comment beside the state store SHALL say that state holds stack-written secrets unencrypted unless the stack adds Alchemy's state encryption.

#### Scenario: A repo that deploys elsewhere
- **WHEN** a config sets `infra: { kind: 'alchemy', deploy: 'none', state: 'postgres' }` with `secrets: 'infisical'`
- **THEN** the generated stack's state reads `STATE_DATABASE_URL` through its Infisical `secrets`, the repo installs the Postgres state packages and no Cloudflare or AWS state provider, and the repo typechecks

#### Scenario: CI with Postgres state
- **WHEN** a config sets `infra.ci` with `state: 'postgres'`, `secrets: 'infisical'` and a cloud deploy target
- **THEN** validation accepts it as a remote store

### Requirement: CI with Postgres state reads its URL from the backend
Config validation SHALL reject `infra.ci` with `state: 'postgres'` unless `secrets` is `'infisical'`. The deploy workflow passes only what opens the backend, so CI can read `STATE_DATABASE_URL` only through the stack's `secrets`.

#### Scenario: No secrets manager
- **WHEN** a config sets `infra.ci` with `state: 'postgres'` and `secrets: 'none'`
- **THEN** loading it fails with a message that CI reads the Postgres state URL from Infisical and names `secrets: 'infisical'`

### Requirement: The credentials stack keeps Postgres state from the shell
With `state: 'postgres'`, the credentials stack SHALL keep its state in Postgres with no cloud state provider. Its `secrets` reads no project it may itself create, so it SHALL read `STATE_DATABASE_URL` from the developer's shell. Its header comment and the README SHALL say so.

#### Scenario: First run
- **WHEN** a developer runs `bun run infra:github` in a repo with `state: 'postgres'` without `STATE_DATABASE_URL` in the shell
- **THEN** the deploy fails naming `STATE_DATABASE_URL`, before any resource changes

#### Scenario: Generated stack
- **WHEN** sync generates a Cloudflare repo with `infra.ci`, `state: 'postgres'` and `secrets: 'infisical'`
- **THEN** `infra/github.ts` uses the Postgres state store, its header says `STATE_DATABASE_URL` comes from the shell for `infra:github`, and the repo typechecks
