# Design

## Context

See proposal.md for motivation. Sync already holds two families to one release each, including packages a repo added itself: Effect (an explicit list, `effectFamily`) and Alchemy (by name prefix, `isAlchemyPackage`). Both go through `isFamilyPackage` and `versionOf` in `packages/cli/src/versions.ts`, and into the root catalog and `overrides` in `generators/root/package-json.ts`.

On npm, checked 2026-12-13:

- `better-auth`, `@better-auth/core`, `drizzle-adapter`, `expo`, `api-key`, `mcp`, `cimd`, `oauth-provider`, `passkey`, `sso`, `stripe` and `telemetry` are all at `latest` 1.7.30. `@better-auth/utils` is at 0.5.3. `@alchemy.run/better-auth` peers on `better-auth ^1.7.5`, so the two families move apart.
- Every `@yielded/*` package is at `beta` 0.1.0-beta.50. Their `latest` tags range from 0.1.0-beta.0 to beta.47.

## Goals / Non-Goals

**Goals:** one Better Auth release and one Yielded Auth release in every synced repo, moved weekly with the rest.

**Non-Goals:** choosing a library for a repo, generating auth code, refusing repos that hold both.

## Decisions

### 1. Families by prefix, with exclusions

Like Alchemy, a family is its name prefix (`better-auth` and `@better-auth/`, or `@yielded/`), so a package Better Auth adds next month is held without a shoemaker release. A package that versions apart (`@better-auth/utils`) is named in an exclusion list. The updater checks every member it knows of (the pinned ones and those in this repo's catalog) exists at the new version before moving, so a new package on its own line shows up as a held update, not a broken install.

*Alternative.* An explicit list like `effectFamily`: any package not on it drifts until someone notices.

### 2. A pin names the tag it follows

A family constant can name its dist-tag (`yielded` follows `beta`). With no tag, the updater reads `latest` as today. When a family's `latest` passes its tag (Yielded's first stable release), the updater says so, and someone removes the tag by hand. Moving off a prerelease line is a decision.

*Alternative.* Take the greater of `latest` and `beta` for every package: Better Auth publishes 1.8 betas under `beta`, so every repo would get them.

### 3. No config key yet

Holding versions needs to know only which packages a repo installs. The `auth` key that picks a library arrives with generated auth wiring (roadmap, "Generators"), once `add-admin-yielded` proves the Yielded side by hand.

## Risks / Trade-offs

- [A Better Auth patch changes behavior a repo depends on, and every repo gets it on the same sync] → The changeset names the release and says to run the repo's auth tests. `shoemaker-admin` lists the installed plugin's routes in a test, so a route change fails here first.
- [Yielded betas break APIs between releases] → The weekly update PR runs e2e, which builds every preset. Once a preset uses Yielded, a break fails there.

## Migration Plan

1. Release. Each repo's next sync moves its Better Auth packages to the pinned release.
2. Rollback: pin the previous release in the repo's catalog by hand and add it to `unmanaged` until the next shoemaker release.
