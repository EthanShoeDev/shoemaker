---
'shoemaker': patch
---

Generated repos get newer dependency versions:

- `distilled`: 1.0.0-rc.23 → 1.0.0-rc.24
- `oxfmt`: 0.82.0 → 0.83.0
- `eslint-plugin-playwright`: ^2.12.2 → ^2.12.3
- `rulesync`: 47.0.0 → 49.0.0
- `@types/react`: ^19.3.3 → ^19.3.4
- `vite`: ^8.4.2 → ^8.4.3
- `flow-remove-types`: ^2.346.0 → ^2.347.0

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
