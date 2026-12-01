# Spec Delta

## ADDED Requirements

### Requirement: Every Alchemy package comes from one main commit
The versions shoemaker emits SHALL pin `alchemy` and every `@alchemy.run/*` package to the pkg.alchemy.run preview build of one alchemy `main` commit. A generated repo SHALL override each of them to that build. The version updater SHALL move all of them, together, to `main`'s newest commit.

#### Scenario: One copy installed
- **WHEN** a generated repo with alchemy infra installs its dependencies
- **THEN** every `alchemy` / `@alchemy.run/*` package in its lockfile resolves to the same commit's preview build, once

#### Scenario: Weekly update
- **WHEN** the version updater runs after alchemy `main` has moved
- **THEN** every Alchemy pin moves to the new commit's builds, and none stays behind

### Requirement: Credentials stack creates the CI Infisical identity
With `infra.ci` and a secrets manager, the credentials stack SHALL create an Infisical machine identity in the configured project. The identity SHALL have only the `viewer` role and OIDC auth that trusts GitHub's tokens from the configured repository's workflows. The stack SHALL write its ID as `INFISICAL_IDENTITY_ID`, and `INFISICAL_DOMAIN` from the developer's environment as `INFISICAL_API_URL`, both as Actions secrets. It SHALL NOT write any Infisical client credential.

#### Scenario: Credentials stack deployed
- **WHEN** a developer with `INFISICAL_DOMAIN` set runs `bun run infra:github`
- **THEN** Infisical has an identity trusting only this repository's workflows, and the repository has the secrets `INFISICAL_IDENTITY_ID` and `INFISICAL_API_URL` and no `INFISICAL_CLIENT_ID` or `INFISICAL_CLIENT_SECRET`

#### Scenario: Domain unset
- **WHEN** a developer runs `bun run infra:github` without `INFISICAL_DOMAIN` set
- **THEN** the deploy fails naming the missing variable, before any resource changes

### Requirement: Deploy jobs request an OIDC token
When the repo uses a secrets manager, every deploy and cleanup job SHALL have `id-token: write`, whatever the cloud.

#### Scenario: Cloudflare deploy job
- **WHEN** sync generates the deploy workflow for a Cloudflare repo using varlock
- **THEN** the deploy and cleanup jobs' permissions include `id-token: write`

## MODIFIED Requirements

### Requirement: Credentials stack for Cloudflare
With `infra.ci` and deploy target `cloudflare`, sync SHALL write a starter `stacks/github.ts`. It mints an account API token scoped to the permission groups alchemy's CI guide lists. With a secrets manager, it writes the token and the account ID as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` into the Infisical project's `prod` environment, folder `/ci`. Without one, it writes them as Actions secrets of the same names.

#### Scenario: Cloudflare credentials stack
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and varlock
- **THEN** `stacks/github.ts` declares the token and writes both values into Infisical `prod` `/ci`, declares no Cloudflare Actions secret, and the repo typechecks

#### Scenario: No secrets manager
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'none'`
- **THEN** `stacks/github.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets on the configured repository

### Requirement: CI credentials come from the environment only
The deploy workflow SHALL hand alchemy its credentials only through environment variables (Actions secrets, variables and OIDC) and, with a secrets manager, through the Infisical environment those unlock. Before deploying, it SHALL check that the credentials it passes as variables are present: Infisical's (with a secrets manager), GitHub's, and the cloud's when they are not loaded from Infisical.

#### Scenario: Missing secret fails early
- **WHEN** `INFISICAL_IDENTITY_ID` is not set on a repository with a secrets manager
- **THEN** the deploy job fails at the preflight check with the missing variable named, before any resource changes

#### Scenario: Cloudflare credentials from Infisical
- **WHEN** a Cloudflare repo with a secrets manager deploys from CI
- **THEN** the preflight does not ask for `CLOUDFLARE_API_TOKEN`, and alchemy reads it from Infisical `prod` `/ci`

## REMOVED Requirements

### Requirement: Credentials stack forwards the secrets-store credential
**Reason**: CI now logs in to Infisical with GitHub's OIDC token as an identity the credentials stack creates, so copying the developer's long-lived client ID and secret into GitHub is no longer needed and is the larger risk.
**Migration**: Follow the changeset steps: set `infra.infisicalProject`, update `stacks/github.ts` from a generated sample, redeploy it with `bun run infra:github`, then delete the `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET`, `INFISICAL_DOMAIN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` Actions secrets.
