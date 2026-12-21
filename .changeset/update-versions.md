---
'shoemaker': patch
'shoemaker-knip-config': patch
'shoemaker-oxfmt-config': patch
'shoemaker-oxlint-config': patch
'shoemaker-oxlint-plugins': patch
'shoemaker-spanoptic': patch
---

Generated repos get newer dependency versions:

- `expoSdk`: ~58.1.3 → ~58.1.4
- `oxfmt`: 0.82.0 → 0.83.0
- `knip`: ^6.56.0 → ^6.57.0
- `jscpd`: ^5.4.3 → ^5.4.4
- `@tanstack/eslint-plugin-query`: ^5.108.7 → ^5.108.9
- `eslint-plugin-playwright`: ^2.12.2 → ^2.12.3
- `turbo`: ^2.11.14 → ^2.11.17
- `tsdown`: ^0.23.10 → ^0.23.11
- `bun-types`: ^1.4.5 → ^1.5.0
- `rulesync`: 47.0.0 → 52.0.0
- `@types/react`: ^19.3.3 → ^19.3.4
- `vite`: ^8.4.2 → ^8.4.4
- `@tanstack/react-query`: ^5.108.7 → ^5.108.9
- `flow-remove-types`: ^2.346.0 → ^2.349.0
- `expo-router`: ~58.1.0 → ~58.1.1
- `typescript`: ^7.0.2 → 7.1.2, exact
- `@effect/tsgo`: 0.78.0 → 0.79.0
- `oxlint` and `@oxlint/plugins`: 1.97.0 → 1.98.0
- `oxlint-tsgolint`: 7.0.2009 → 7.1.2000
- nixpkgs in a new repo's `flake.lock`: 5845f98 → 1e69be9

Bun moves from 1.4.5 to 1.5.0: `packageManager`, `devEngines`, the flake's
overlay (new archive hashes) and the CI setup action, and `doctor`'s
`bun-version` check expects 1.5.0.

TypeScript, oxlint, oxlint-tsgolint and `@effect/tsgo` move as one: the
`prepare` script's `effect-tsgo patch` refuses a TypeScript, oxlint or tsgolint
the installed `@effect/tsgo` doesn't list, and 0.79.0 lists only tsgolint
7.1.2000. TypeScript is exact so a new repo can't resolve past what it lists.

`shoemaker-spanoptic` moves to `@opentui/core` 0.9.19, and the config packages
to the knip, oxfmt, oxlint, tsgolint, `@effect/tsgo` and lint plugin versions
above.

Existing repos, in order:

1. If the root catalog has `typescript` above 7.1.2, set it to `7.1.2`: sync
   never lowers a version the repo raised itself.
2. Run `bun run shoemaker:sync`.
3. Re-enter the dev shell, so it has Bun 1.5.0, then run `bun install`.
4. Move the tag by hand in a Dockerfile on `oven/bun:1.4.5`; `doctor` reports it.
