# repo-options Specification

## Purpose

Defines the `shoemaker.config.ts` options for a repo with tooling of its own, an adopted one in particular: Bun's test runner, root checks the repo writes, paths the linters skip, and version pins in place of shoemaker's. Each lets such a repo take sync's output as it is, with no local patch to shoemaker.

## Requirements

### Requirement: A library-only repo may test on Bun's runner
With `testRunner: 'bun'`, every workspace package SHALL run `bun test --pass-with-no-tests`, and the root `test` script SHALL be `bun test packages`. Sync SHALL emit no vitest config, no `vitest`, `vite` or `@effect/vitest` dependency or catalog entry, and no vitest editor extension. Unset means vitest.

#### Scenario: An adopted repo of libraries
- **WHEN** a repo with only library packages sets `testRunner: 'bun'` and syncs
- **THEN** `bun run test` and the task runner's `test` run `bun test`, and the repo installs no vitest

### Requirement: Bun's runner is the repo's convention throughout
Under `testRunner: 'bun'`, a new library package's starter test SHALL use `bun:test` and pass the repo's lint, AGENTS.md SHALL describe Bun's runner, and doctor's `no-bun-test` SHALL pass. The config SHALL be rejected when the repo has an app, whose starter tests are vitest's.

#### Scenario: A new library
- **WHEN** a library package is added to a repo on Bun's runner
- **THEN** its starter test imports `bun:test` and `bun run lint:check` passes

#### Scenario: A repo with an app
- **WHEN** a config with an app sets `testRunner: 'bun'`
- **THEN** loading it fails, naming the app

### Requirement: A repo's own checks run in the lint aggregates
Each `checks` entry SHALL name a root script (`check`) and optionally its fixer (`fix`) and cache inputs (`inputs`). Sync SHALL add `check` to `lint:check`'s root checks and `fix` (else `check`) to `lint`'s, as root tasks keyed by `inputs`, or uncached without them. Sync SHALL NOT write the scripts. Doctor SHALL fail on a check whose script the root `package.json` lacks. A name listed twice SHALL be rejected.

#### Scenario: A Nix linter
- **WHEN** the config lists `{ check: 'nix:deadnix:check', fix: 'nix:deadnix:fix', inputs: ['**/*.nix'] }`
- **THEN** `lint:check` runs `nix:deadnix:check`, cached on the `.nix` files, and `lint` runs `nix:deadnix:fix`

#### Scenario: A check never written
- **WHEN** the config lists `node:check` and the root `package.json` has no such script
- **THEN** `shoemaker doctor` fails, naming `node:check`

### Requirement: One list of ignored paths
Globs in `ignore` SHALL be skipped by oxlint, oxfmt, knip and jscpd alike, beside the paths shoemaker itself ignores.

#### Scenario: Notes kept as written
- **WHEN** the config sets `ignore: ['docs/**']`
- **THEN** none of the four tools reports a file under `docs/`

### Requirement: The config may pin a version in place of shoemaker's
`versions` SHALL map package names to the spec sync writes for them in place of shoemaker's pin. `SHOEMAKER_VERSION_OVERRIDES` SHALL still win. A name shoemaker never pins, or a spec of `latest`, `*` or empty, SHALL be rejected.

#### Scenario: A preview build until its release
- **WHEN** the config sets `versions: { 'shoemaker-alchemy': '<preview URL>' }`
- **THEN** sync writes that URL to the catalog, and `sync --check` reports no drift

### Requirement: nix fmt formats every Nix file
`nix:fmt:check` and `nix:fmt:fix` SHALL format every `.nix` file git tracks or would track, not only `flake.nix`, and the check's cache SHALL key on them. Outside a git checkout they SHALL format `flake.nix` alone.

#### Scenario: Modules beside the flake
- **WHEN** a repo keeps Nix modules under `nix/` and one is unformatted
- **THEN** `bun run nix:fmt:check` fails
