# Spec Delta

## ADDED Requirements

### Requirement: Every Better Auth package comes from one release
A synced repo SHALL hold `better-auth` and each `@better-auth/*` package released with it to one version in its root catalog and `overrides`, whether a generator installs it or the repo added it. Packages Better Auth versions on their own line SHALL NOT be held to it.

#### Scenario: Packages the repo added at different versions
- **WHEN** a repo's packages depend on `better-auth` at 1.7.15 and `@better-auth/expo` at 1.7.18, and the repo syncs
- **THEN** the root catalog and `overrides` hold both at the release shoemaker pins

#### Scenario: A package on its own version line
- **WHEN** a repo depends on `@better-auth/utils`
- **THEN** sync does not move it to `better-auth`'s version

### Requirement: Every Yielded Auth package comes from one release
A synced repo SHALL hold every `@yielded/*` package it installs to one version in its root catalog and `overrides`, whether a generator installs it or the repo added it.

#### Scenario: Server and persistence packages
- **WHEN** a repo depends on `@yielded/auth` and `@yielded/auth-persistence`, and syncs
- **THEN** both resolve to the release shoemaker pins, once each in the lockfile

### Requirement: Both auth families may coexist
Sync SHALL hold each auth family to its own release when a repo installs both, and SHALL NOT report a repo that does.

#### Scenario: A repo moving between libraries
- **WHEN** a repo depends on `better-auth` and `@yielded/auth`
- **THEN** sync holds each family to its pinned release and `sync --check` reports no drift

### Requirement: Prerelease-only families follow their tag
The version updater SHALL move a family that publishes only prereleases by the npm dist-tag its pin names, and SHALL move every family as one. It SHALL hold a family back, and say why, when any member is not published at the new version.

#### Scenario: Yielded publishes a beta
- **WHEN** npm's `beta` tag for `@yielded/auth` is newer than the pin and its `latest` tag is older
- **THEN** the updater moves the `yielded` pin to the `beta` release

#### Scenario: One member missing
- **WHEN** `better-auth` 1.8.0 is `latest` but one family member has no 1.8.0
- **THEN** the updater leaves the `betterAuth` pin and reports the missing member
