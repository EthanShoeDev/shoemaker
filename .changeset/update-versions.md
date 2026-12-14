---
'shoemaker': patch
---

Generated repos get newer dependency versions:

- `expoSdk`: ~58.1.2 → ~58.1.3
- `@effect/tsgo`: 0.76.2 → 0.78.0
- `knip`: ^6.55.0 → ^6.56.0
- `tsdown`: ^0.23.9 → ^0.23.10
- `@types/node`: ^26.6.11 → ^26.6.12
- `@changesets/cli`: ^3.1.0 → ^3.2.0
- `@fission-ai/openspec`: 2.3.0 → 2.4.1
- `rulesync`: 45.0.0 → 47.0.0
- `expo-router`: ~58.0.35 → ~58.1.0
- `expo-dev-client`: ~58.0.22 → ~58.0.23
- nixpkgs in a new repo's `flake.lock`: 58deea6 → 5845f98

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
