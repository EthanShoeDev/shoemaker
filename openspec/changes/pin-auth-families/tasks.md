# Tasks

Package tasks also pass `bunx turbo run lint:check --filter=<pkg>` and `bun run test`.

## 1. Families

- [ ] 1.1 Add `betterAuth` and `yielded` to `packages/cli/src/versions.ts` with their families (prefix plus exclusions), and include them in `isFamilyPackage` and `versionOf`; verify unit tests for `@better-auth/expo` (held), `@better-auth/utils` (not held) and `@yielded/oauth` (held)
- [ ] 1.2 Hold both families in the root catalog and `overrides`; verify each `sync-upgrades` scenario of this change in the engine tests, including a repo with both families and `sync --check` clean afterwards
- [ ] 1.3 Move this repo's root catalog to the constants; verify `bun install` and `shoemaker-admin`'s tests pass at 1.7.30

## 2. Updater

- [ ] 2.1 Let a family constant name a dist-tag, and move `yielded` by `beta`; verify with recorded npm answers that a newer `beta` moves the pin and a stale `latest` does not
- [ ] 2.2 Move each auth family as one and hold it when a member is missing, reporting a `latest` that passed the tag; verify both cases with recorded answers

## 3. Release

- [ ] 3.1 README, where it describes the version families sync holds, and a changeset (patch) naming the Better Auth release synced repos move to and saying to run their auth tests; verify the README lists both auth families
