---
'shoemaker': patch
---

Generated repos get newer dependency versions:

- `effect`: 4.2.0 → 4.2.1
- `tanstackRouter`: ^1.170.46 → ^1.171.0
- `oxfmt`: 0.81.0 → 0.82.0
- `knip`: ^6.51.0 → ^6.53.0
- `@tanstack/eslint-plugin-query`: ^5.108.4 → ^5.108.6
- `turbo`: ^2.11.13 → ^2.11.14
- `rulesync`: 43.20.0 → 43.20.1
- `@tanstack/react-start`: ^1.170.0 → ^1.170.1
- `@tanstack/router-plugin`: ^1.170.0 → ^1.170.1
- `@tanstack/react-query`: ^5.108.4 → ^5.108.6
- `flow-remove-types`: ^2.343.0 → ^2.346.0
- `uniwind`: ^1.14.0 → ^1.14.1

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
