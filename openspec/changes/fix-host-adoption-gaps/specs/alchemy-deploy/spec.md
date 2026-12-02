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
