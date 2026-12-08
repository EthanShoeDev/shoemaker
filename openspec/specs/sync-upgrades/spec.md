# sync-upgrades Specification

## Purpose

Keeps `shoemaker sync` working inside a host that is part way through an upgrade: the CLI runs on its own Effect, every package of a release family lands on one version, and files whose sync strategy changes between versions upgrade without conflicts.

## Requirements

### Requirement: The CLI runs on its own Effect
The published `shoemaker` bin SHALL carry the Effect release it was built with. A host's root `overrides` or catalog pins for `effect` or `@effect/*` SHALL NOT change the Effect the CLI runs on. The types the package publishes MAY still import Effect.

#### Scenario: Sync from inside a repo pinned to the old release
- **WHEN** a repo whose root `overrides` pin `effect` to an older minor installs the new shoemaker and runs `bun run shoemaker:sync`
- **THEN** sync completes and moves the repo's Effect pins to the release the CLI names, without `bunx shoemaker@<version>`

#### Scenario: Nothing Effect is loaded from the host
- **WHEN** the published bin is inspected
- **THEN** it imports no `effect` or `@effect/*` module at runtime

### Requirement: Every Effect package comes from effect's release
A generated repo SHALL hold every Effect-family package it installs (`effect` and the `@effect/*` packages released with it) to `effect`'s version in its root catalog and `overrides`. This applies whether a generator installs the package or the repo added it.

#### Scenario: Packages the repo added
- **WHEN** a repo's packages depend on `@effect/sql-d1` and `@effect/platform-browser` through the catalog, which no generator installs, and sync moves Effect to a new release
- **THEN** the root catalog and `overrides` both hold those two packages at the new `effect` version

#### Scenario: A catalog entry nothing depends on yet
- **WHEN** the root catalog lists an Effect-family package that no workspace package depends on
- **THEN** sync still moves its catalog entry to `effect`'s version

### Requirement: A file that becomes managed upgrades in place
When a file sync owned in the previous version is managed (sync owns marked regions; the rest is the repo's) in the new one, sync SHALL replace it with the managed version if the file on disk still matches what sync last wrote. It SHALL report no missing region and SHALL NOT keep the old unmarked content alongside the new region. If the repo edited the file, sync SHALL report a conflict naming the file and write nothing, as for an edited owned file; `--force` SHALL write the managed version.

#### Scenario: Untouched .envrc
- **WHEN** a repo whose `.envrc` is exactly the `use flake` sync wrote syncs to a version where `.envrc` is managed
- **THEN** `.envrc` holds one shoemaker region with one `use flake`, and `sync --check` reports no drift

#### Scenario: Edited .envrc
- **WHEN** the repo had added a line to its owned `.envrc` before the upgrade
- **THEN** sync reports a conflict for `.envrc` and leaves the file as it was
