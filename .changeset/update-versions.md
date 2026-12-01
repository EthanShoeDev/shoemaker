---
'shoemaker': patch
---

Generated repos get newer dependency versions:

- `oxfmt`: 0.80.0 → 0.81.0
- `foldkit`: ~0.171.0 → ~0.171.1
- `@foldkit/devtools`: ~0.171.0 → ~0.171.1

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
