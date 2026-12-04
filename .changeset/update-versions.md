---
'shoemaker': patch
'shoemaker-oxlint-config': patch
'shoemaker-spanoptic': patch
---

Generated repos get newer dependency versions:

- `expoSdk`: ~58.1.0 → ~58.1.1
- `@effect/tsgo`: 0.74.1 → 0.74.4
- `oxlint`, `@oxlint/plugins`: 1.95.0 → 1.96.0 (`@effect/tsgo` 0.74.4 lists it)
- `knip`: ^6.49.0 → ^6.51.0
- `nx`: ^24.1.0 → ^24.1.1
- `tsdown`: ^0.23.7 → ^0.23.8
- `@changesets/changelog-github`: ^2.0.0 → ^2.0.1
- `@fission-ai/openspec`: 2.2.0 → 2.3.0
- `vite`: ^8.4.0 → ^8.4.1
- `@vitejs/plugin-react`: ^6.3.0 → ^6.3.1
- `expo-router`: ~58.0.33 → ~58.0.34

`shoemaker-oxlint-config` and `shoemaker-oxlint-plugins` peer on oxlint 1.96.0
and `@effect/tsgo` 0.74.4. oxlint 1.96 adds six `vitest/padding-around-*`
rules (`all`, `expect-groups`, `describe-blocks`, `before-all-blocks`,
`before-each-blocks`, `after-each-blocks`); `shoemaker-oxlint-config` turns
them off with the other padding rules, since blank-line layout is not a lint
concern. `shoemaker-spanoptic` moves to `@opentui/core` 0.9.13.

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
