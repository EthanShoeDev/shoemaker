---
'shoemaker': patch
---

Generated repos get newer dependency versions:

- `effect`: 4.2.1 → 4.2.2
- `oxlint`: 1.98.0 → 1.99.0
- `tanstackRouter`: ^1.171.0 → ^1.172.1
- `expoSdk`: ~58.1.4 → ~58.1.5
- `@effect/tsgo`: 0.79.0 → 0.80.0
- `oxfmt`: 0.83.0 → 0.85.0
- `knip`: ^6.57.0 → ^6.59.0
- `jscpd`: ^5.4.4 → ^5.5.0
- `@tanstack/eslint-plugin-query`: ^5.108.9 → ^5.109.0
- `nx`: ^24.1.1 → ^24.2.1
- `tsdown`: ^0.23.11 → ^0.23.13
- `@fission-ai/openspec`: 2.4.1 → 2.4.2
- `rulesync`: 52.0.0 → 57.0.0
- `vite`: ^8.4.4 → ^8.4.6
- `@vitejs/plugin-react`: ^6.3.1 → ^6.4.0
- `@tanstack/react-start`: ^1.170.1 → ^1.170.3
- `@tanstack/router-plugin`: ^1.170.1 → ^1.170.3
- `@tanstack/react-query`: ^5.108.9 → ^5.109.0
- `@tanstack/react-router-ssr-query`: ^1.167.3 → ^1.167.4
- `flow-remove-types`: ^2.349.0 → ^2.353.0
- `shiki`: ^4.7.0 → ^4.8.2
- `expo-router`: ~58.1.1 → ~58.1.2
- `expo-linking`: ~58.0.17 → ~58.0.18
- `nixpkgs` in a new repo's `flake.lock`: 1e69be9 → dc6ea02
- `android-nixpkgs` in a new Expo repo's `flake.lock`: 37100df → 13e31de

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
