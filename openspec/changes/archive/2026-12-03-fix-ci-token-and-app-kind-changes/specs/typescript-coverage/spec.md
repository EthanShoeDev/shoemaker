## ADDED Requirements

### Requirement: Ignored TypeScript folders belong in .external
Doctor and adopt SHALL report every gitignored folder that holds TypeScript files, unless it is inside `.external/`, a dependency folder, a dot-folder or a build-output folder (`dist`, `tmp`, `coverage`). Each finding SHALL name the folder and say to move it into `.external/`, which the root typecheck and lint skip. Gitignored single files SHALL NOT be reported.

#### Scenario: A reference clone under docs
- **WHEN** a repo's `.gitignore` lists `docs/cloned-repos-as-docs` and that folder holds `.ts` files
- **THEN** doctor reports `docs/cloned-repos-as-docs` and says to move it into `.external/`

#### Scenario: Reference clones already in .external
- **WHEN** gitignored reference clones sit in `.external/`
- **THEN** doctor reports nothing about them

#### Scenario: Adopting a repo with an ignored clone
- **WHEN** `shoemaker adopt` runs in a repo with a gitignored folder of TypeScript outside `.external/`
- **THEN** after syncing, adopt prints the same finding

#### Scenario: Build output is not reported
- **WHEN** a gitignored `dist/` or `node_modules/` holds `.ts` or `.d.ts` files
- **THEN** doctor reports nothing about them
