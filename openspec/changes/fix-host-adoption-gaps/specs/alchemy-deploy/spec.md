## MODIFIED Requirements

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
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and varlock
- **THEN** `stacks/github.ts` declares the token and the `/ci` folder, writes both values into that folder in Infisical `prod`, declares no Cloudflare Actions secret, and the repo typechecks

#### Scenario: A hand-made project
- **WHEN** `infra.infisicalProject` is a project UUID
- **THEN** `stacks/github.ts` creates no project but still declares the `/ci` folder in it

#### Scenario: No secrets manager
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'none'`
- **THEN** `stacks/github.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets on the configured repository

### Requirement: Every Alchemy package comes from one main commit
The versions shoemaker emits SHALL pin `alchemy`, every `@alchemy.run/*` package and the `@distilled.cloud/*` SDKs they use to the pkg.alchemy.run preview build of one alchemy `main` commit. A generated repo SHALL hold each one it installs to that build in its root catalog and `overrides`, whether a generator installs it or the repo added it. The version updater SHALL move all of them, together, to `main`'s newest commit.

#### Scenario: One copy installed
- **WHEN** a generated repo with alchemy infra installs its dependencies
- **THEN** every `alchemy` / `@alchemy.run/*` package in its lockfile resolves to the same commit's preview build, once

#### Scenario: A package the repo added
- **WHEN** a workspace package depends on `@alchemy.run/sql`, which no generator installs, and the repo syncs
- **THEN** the root catalog and `overrides` hold `@alchemy.run/sql` to the same commit's preview build as `alchemy`

#### Scenario: Weekly update
- **WHEN** the version updater runs after alchemy `main` has moved
- **THEN** every Alchemy pin moves to the new commit's builds, and none stays behind
