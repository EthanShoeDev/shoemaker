---
'shoemaker': patch
---

Generated repos get newer dependency versions:

- `oxfmt`: 0.83.0 → 0.84.0
- `@fission-ai/openspec`: 2.4.1 → 2.4.2
- `vite`: ^8.4.4 → ^8.4.5
- `flow-remove-types`: ^2.349.0 → ^2.350.0
- `android-nixpkgs` in a new Expo repo's `flake.lock`: 37100df → 08aaf91

Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
repo already raised past these stays as it is.
