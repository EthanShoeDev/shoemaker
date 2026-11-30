---
'shoemaker': patch
---

Generated repos get newer dependency versions:

- `@tanstack/react-start`: ^1.169.7 → ^1.170.0
- `@tanstack/router-plugin`: ^1.169.0 → ^1.170.0

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
