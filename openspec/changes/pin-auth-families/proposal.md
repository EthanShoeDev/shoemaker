# Proposal

## Why

Five repos synced by shoemaker run Better Auth, at four versions (1.7.15 to 1.7.29), each moved by hand. Shoemaker already holds Effect and Alchemy to one release in every repo; auth libraries drift because nothing holds them. Yielded Auth (`@yielded/*`), the Effect-native alternative a repo can now try, publishes only under npm's `beta` tag, so the version updater, which reads `latest`, would pin a release 49 betas old.

This is the first step of offering a choice between Better Auth and Yielded Auth. It reaches every existing repo through `sync` and needs no config.

## What Changes

- Sync holds `better-auth` and the `@better-auth/*` packages released with it (all but `@better-auth/utils`, which has its own version line) to one release in the root catalog and `overrides`, whether a generator installs them or the repo added them.
- Sync holds every `@yielded/*` package to one release the same way.
- `versions.ts` gains a `betterAuth` and a `yielded` constant, and the families that go with them.
- The version updater learns to follow a dist-tag other than `latest` for a family that publishes only prereleases, and moves `yielded` by its `beta` tag. It moves each auth family as one, and holds a family back if any member is missing at the new version, as it does for Effect.
- A repo may hold both families at once, as when it moves from one to the other.

Not in this change: an `auth` config key, generated auth wiring, or the admin's Yielded adapter (`add-admin-yielded`). See `openspec/ROADMAP.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sync-upgrades`: two families join Effect's rule that a release family lands on one version, and the updater may follow a prerelease tag.

## Impact

- **CLI**: `packages/cli/src/versions.ts`, `generators/root/package-json.ts` (catalog and `overrides`), `scripts/update-versions.ts`.
- **This repo**: the root catalog's `better-auth` pins (used by `shoemaker-admin`) move with the constant.
- **Other repos**: the next sync moves their Better Auth packages to the pinned release. Better Auth patch releases have changed admin routes before, so the changeset lists the release and says to run the repo's auth tests.
