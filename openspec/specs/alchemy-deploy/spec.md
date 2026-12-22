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

### Requirement: A repo may name its own stages
With `infra.scripts: false`, sync SHALL write none of the root `infra:dev`, `infra:plan`, `infra:deploy` and `infra:destroy` scripts, and the generated AGENTS.md SHALL state its rules about running Alchemy in terms of Alchemy itself, not those scripts. Unset or `true` keeps the scripts.

#### Scenario: Stages named after hosts
- **WHEN** a repo with `infra.scripts: false` syncs
- **THEN** its root `package.json` has no `infra:*` script, and AGENTS.md says never to wrap Alchemy in the secrets runner rather than the `infra:*` scripts

### Requirement: Agents run Alchemy only as the config allows
By default the generated AGENTS.md SHALL tell agents never to run Alchemy's dev, plan, deploy or destroy without the user's permission, since a plan creates a remote state store. With `infra.agentsMayRun: true` it SHALL let them run dev, plan and deploy when a task needs them, and SHALL still require the user's permission for a destroy. The profile rule SHALL hold either way.

#### Scenario: A repo that lets agents deploy
- **WHEN** a repo with `infra.agentsMayRun: true` syncs
- **THEN** AGENTS.md lets agents run plan and deploy without asking, and still forbids a destroy without permission

### Requirement: Deploy does not ask twice
`infra:deploy` SHALL deploy without an interactive confirmation. `infra:destroy` SHALL keep alchemy's confirmation.

#### Scenario: Deploy runs straight through
- **WHEN** a developer runs `bun run infra:deploy` in an interactive terminal
- **THEN** alchemy applies the plan without prompting

#### Scenario: Destroy still asks
- **WHEN** a developer runs `bun run infra:destroy`
- **THEN** alchemy asks for confirmation before deleting anything

### Requirement: CI deploy is opt-in and validated
`infra.ci` in `shoemaker.config.ts` SHALL turn on CI deploys. It names the repository (`owner/name`) and its host as `forge`, `'github'` (the default) or `'gitea'`. On GitHub it also sets `previews`, which defaults to on. With `forge: 'gitea'`, sync SHALL write no credentials stack, deploy script or deploy workflow, and SHALL read no Infisical `/ci` folder; the repo writes its own. `init` SHALL ask for the host when infra allows a CI deploy, offering the git remote's host first. Config validation SHALL reject `infra.ci` unless the deploy target is a cloud and the state store is remote. With `ci: 'github'`, sync SHALL also write the deploy workflow. Without it, sync SHALL write the credentials stack and its `infra:github` script, and leave deploying to the repo's own workflows.

#### Scenario: Local state is rejected
- **WHEN** a config sets `infra.ci` with `state: 'local'`
- **THEN** sync fails with a message that CI deploys need a remote state store

#### Scenario: No CI, no deploy files
- **WHEN** a config has alchemy infra without `infra.ci`
- **THEN** sync writes no `infra/github.run.ts`, no deploy workflow and no `infra:github` script

#### Scenario: A Gitea repository
- **WHEN** a config sets `infra.ci: { forge: 'gitea', repository: 'acme/app' }`
- **THEN** sync writes the files it would without `infra.ci`, with no `infra/github.run.ts` and no `infra:github` script

#### Scenario: The repo's own CI
- **WHEN** a config sets `infra.ci` with `ci: 'none'`
- **THEN** sync writes `infra/github.run.ts` and `infra/infisical.ts`, and no deploy or CI workflow

### Requirement: Credentials stack for Cloudflare
With `infra.ci` and deploy target `cloudflare`, sync SHALL write a starter `infra/github.run.ts`. It mints an account API token scoped to the permission groups alchemy's CI guide lists. With a secrets manager, it declares the Infisical project's `prod` folder `/ci` and writes the token and the account ID into it as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Without one, it writes them as Actions secrets of the same names.

#### Scenario: Cloudflare credentials stack
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'infisical'`
- **THEN** `infra/github.run.ts` declares the token and the `/ci` folder, writes both values into that folder in Infisical `prod`, declares no Cloudflare Actions secret, and the repo typechecks

#### Scenario: A hand-made project
- **WHEN** `infra.infisicalProject` is a project UUID
- **THEN** `infra/github.run.ts` creates no project but still declares the `/ci` folder in it

#### Scenario: No secrets manager
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'none'`
- **THEN** `infra/github.run.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets on the configured repository

### Requirement: Credentials stack for AWS
With `infra.ci` and deploy target `aws`, the starter `infra/github.run.ts` SHALL create GitHub's OIDC identity provider and a role that only the configured repository's workflows can assume. It writes the role ARN and region as the Actions variables `AWS_ROLE_ARN` and `AWS_REGION`.

#### Scenario: AWS credentials stack
- **WHEN** sync generates an AWS repo with `infra.ci`
- **THEN** `infra/github.run.ts` declares the OIDC provider, a role whose trust is limited to `repo:<owner>/<name>:*`, and both variables, and the repo typechecks

### Requirement: Credentials stack creates the CI Infisical identity
With `infra.ci` and a secrets manager, the credentials stack SHALL create an Infisical machine identity in the configured project. The identity SHALL have only the `viewer` role and OIDC auth that trusts GitHub's tokens from the configured repository's workflows. The stack SHALL write its ID as `INFISICAL_IDENTITY_ID`, and `INFISICAL_DOMAIN` from the developer's environment as `INFISICAL_API_URL`, both as Actions secrets. It SHALL NOT write any Infisical client credential.

#### Scenario: Credentials stack deployed
- **WHEN** a developer with `INFISICAL_DOMAIN` set runs `bun run infra:github`
- **THEN** Infisical has an identity trusting only this repository's workflows, and the repository has the secrets `INFISICAL_IDENTITY_ID` and `INFISICAL_API_URL` and no `INFISICAL_CLIENT_ID` or `INFISICAL_CLIENT_SECRET`

#### Scenario: Domain unset
- **WHEN** a developer runs `bun run infra:github` without `INFISICAL_DOMAIN` set
- **THEN** the deploy fails naming the missing variable, before any resource changes

### Requirement: The credentials stack deploys from a workstation at a fixed stage
`bun run infra:github` SHALL deploy `infra/github.run.ts` at stage `prod`, without a second confirmation, using the developer's alchemy profile. The deploy workflow SHALL NOT run it.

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
- **WHEN** an Effect UI app with `domain: 'sample.dev'` deploys to stage `prod`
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

#### Scenario: Alchemy publishes a release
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
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and an Effect UI app with `domain: 'sample.dev'`
- **THEN** the token in `infra/github.run.ts` has a second policy granting Zone Read, Workers Routes Write and DNS Write on `com.cloudflare.api.account.zone.*`, nested under the account's resource, and the repo typechecks

#### Scenario: No custom domain
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and no app sets `domain`
- **THEN** the token has only the account policy and grants nothing on zones

### Requirement: The credentials stack states the Cloudflare login it needs
The Cloudflare `infra/github.run.ts` and the wiki's deploys page SHALL say that the profile running `infra:github` needs either Cloudflare OAuth with the "Account API Token Provisioning" scope (All Scopes, or Custom with it ticked) or an API token with API Tokens Write. They SHALL name the command that re-authorizes the profile, and SHALL NOT claim OAuth cannot mint tokens.

#### Scenario: A profile on Basic OAuth scopes
- **WHEN** a developer reads the generated `infra/github.run.ts` after `infra:github` fails with "Unauthorized to access requested resource" on `AccountApiToken`
- **THEN** its header comment names the missing scope and `bunx alchemy profile edit --reconfigure Cloudflare` as the fix

### Requirement: The deploy token's permission groups are explained
The Cloudflare `infra/github.run.ts` SHALL say which of the token's permission groups a generated Worker site needs and which only serve resources the repo adds by hand, so a developer can trim the token without failing a deploy.

#### Scenario: Trimming the token
- **WHEN** a developer reads the token's policy in `infra/github.run.ts`
- **THEN** a comment marks Workers Scripts, Account Settings, Secrets Store and Workers Tail as needed by every deploy, and KV, R2, D1, Queues and Pages as needed only by resources of those kinds

### Requirement: Stack files live in infra/
Every stack file sync generates outside `alchemy.run.ts` SHALL live in `infra/` (`infra/infisical.ts`, `infra/infisical-guard.ts`, `infra/github.run.ts`), and every generated script, check, config and doc SHALL name that folder. `alchemy.run.ts` SHALL stay at the root, where the Alchemy CLI reads it. `shoemaker doctor` SHALL fail while a `stacks/` folder exists, pointing to the changeset's migration steps.

Every file that default-exports a Stack SHALL be named `*.run.ts`; every other file in `infra/` is code the stacks share. `shoemaker doctor` SHALL fail on a file in `infra/` that default-exports a Stack under another name, giving the `git mv` that renames it.

#### Scenario: New repo
- **WHEN** sync generates a repo with `infra.ci` and `secrets: 'infisical'`
- **THEN** the stack files are in `infra/`, `infra:github` deploys `infra/github.run.ts`, `alchemy.run.ts` imports `./infra/infisical.ts`, and there is no `stacks/` folder

#### Scenario: Repo made by an older shoemaker
- **WHEN** a repo with `stacks/` syncs to this version
- **THEN** sync writes the owned `infra/infisical.ts` and `infra/infisical-guard.ts`, reports the `stacks/` copies as orphans, and doctor fails naming `stacks/` until the migration steps move `stacks/github.ts` and the `alchemy.run.ts` import

#### Scenario: Credentials stack at its former path
- **WHEN** a repo with `infra/github.ts` or `stacks/github.ts` syncs to this version before renaming it
- **THEN** sync writes no `infra/github.run.ts`, even with `--force`, and reports a conflict naming the `git mv` to run

#### Scenario: A hand-written stack
- **WHEN** `infra/dns.ts` contains `export default Alchemy.Stack(`
- **THEN** doctor fails and says to rename it to `infra/dns.run.ts`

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
- **THEN** `infra/github.run.ts` uses the Postgres state store, its header says `STATE_DATABASE_URL` comes from the shell for `infra:github`, and the repo typechecks

### Requirement: Each repo deploys with one alchemy profile
`init` SHALL ask which alchemy profile a repo with Alchemy infra deploys with (`--alchemy-profile`, default `personal`) and write it to `infra.profile`. With `infra.profile` set, the managed `.envrc` region SHALL export it as `ALCHEMY_PROFILE`, and every generated stack SHALL run `refuseOtherProfiles` from the owned `infra/profile.ts` at import with `Effect.runSync(refuseOtherProfiles)`, an Effect that fails with a typed `ProfileRefused` error (so `runSync` throws) unless the profile alchemy would select (`--profile`, else `ALCHEMY_PROFILE`, else `default`) is `infra.profile`. With `CI` set, alchemy reads no profile and the guard SHALL pass. `doctor` SHALL fail while `infra.profile` is unset or a stack (`alchemy.run.ts`, `infra/**/*.run.ts`) does not run the guard.

#### Scenario: A bare alchemy command outside the dev shell
- **WHEN** a repo with `infra.profile: 'personal'` runs `bunx alchemy deploy --stage prod` in a shell without `ALCHEMY_PROFILE`
- **THEN** importing `alchemy.run.ts` throws, naming profile `default` and the repo's profile, before any state store or secrets backend is reached

#### Scenario: Another profile in the dev shell
- **WHEN** a developer runs `bun run infra:deploy` with `ALCHEMY_PROFILE=work` exported
- **THEN** the script's `--profile personal` wins and the deploy proceeds under `personal`

#### Scenario: CI
- **WHEN** the deploy workflow runs with `CI=true` and no profile
- **THEN** the guard passes and alchemy logs in from the environment

#### Scenario: An older repo
- **WHEN** a repo synced before the guard existed runs `shoemaker doctor`
- **THEN** it fails on the unset profile or on each stack that doesn't run `Effect.runSync(refuseOtherProfiles)`, pointing at the changeset's steps
