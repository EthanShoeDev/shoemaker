# typescript-coverage Specification

## Purpose

Guarantees that every TypeScript file in a generated repo is typechecked, linted and dead-code checked wherever it sits, so a new folder can never silently fall outside the checks.

## Requirements

### Requirement: Root tsconfig covers every root-level folder
The root tsconfig SHALL include every TypeScript file outside the workspace packages, in any folder at any depth. It SHALL exclude the workspace package folders, which check themselves, and the root's build output. Dependency folders and dot-folders stay out.

#### Scenario: A new root folder is typechecked
- **WHEN** a developer adds `infra/github.run.ts` (or `scripts/deep/tool.ts`) to a generated repo with a type error in it
- **THEN** the root `typecheck` task fails on that file without any config change

#### Scenario: Packages are not checked twice
- **WHEN** the root typecheck runs
- **THEN** it does not include any file under a workspace package folder (`apps/*`, `packages/*`)

#### Scenario: Dependencies and tool state stay out
- **WHEN** `node_modules/`, `.alchemy/` or another dot-folder holds `.ts` files
- **THEN** the root typecheck does not include them

### Requirement: Package tsconfigs cover their whole package
Each generated package tsconfig SHALL include every TypeScript file in its package except its build output and native project folders. Files that sit in `src/`, `test/` or `scripts/` today stay included.

#### Scenario: A new package folder is typechecked
- **WHEN** a developer adds `apps/web/e2e/home.ts` with a type error
- **THEN** that package's `typecheck` fails on it without any config change

#### Scenario: Build output is not checked
- **WHEN** a package's `dist/` (or its kind's other build output) holds generated `.d.ts` files
- **THEN** the package typecheck does not include them

### Requirement: Root lint covers what the root typecheck covers
The root lint check and fix commands SHALL lint every file the root tsconfig includes, and no file inside a workspace package.

#### Scenario: Lint reaches a new root folder
- **WHEN** `infra/github.run.ts` breaks a lint rule
- **THEN** the root `oxlint:check` task fails on it

### Requirement: Root task inputs match root coverage
The task runner's inputs for the root typecheck and lint tasks SHALL include every root TypeScript file the root tsconfig covers, for both turbo and nx. A change to any of them SHALL invalidate the cached result.

#### Scenario: Cache misses on a nested root file
- **WHEN** the root typecheck has a cached pass and a developer edits `infra/github.run.ts`
- **THEN** the next root typecheck runs again instead of replaying the cached pass

### Requirement: Stack files are knip entry points
When the repo has alchemy stacks outside `alchemy.run.ts`, knip SHALL treat each stack file (`infra/**/*.run.ts`) as an entry point. Knip SHALL NOT report a stack file as unused, and SHALL report any other unused file in `infra/`.

#### Scenario: Credentials stack is not reported unused
- **WHEN** the repo has `infra/github.run.ts` and nothing imports it
- **THEN** `knip:check` passes

### Requirement: A coverage check fails on unchecked TypeScript
`shoemaker check ts-coverage` SHALL list every TypeScript file (`.ts`, `.tsx`, `.mts`, `.cts`) that git tracks or would track. It SHALL fail when any is included by no tsconfig in the repo. Each uncovered file is named with the tsconfig expected to cover it. The check SHALL run as part of the root lint checks and as a doctor check.

#### Scenario: Uncovered file fails the check
- **WHEN** a hand-edited package tsconfig drops a folder that holds `.ts` files
- **THEN** `shoemaker check ts-coverage` exits non-zero and names each uncovered file

#### Scenario: Generated repo passes
- **WHEN** `shoemaker sync` generates any preset
- **THEN** `shoemaker check ts-coverage` passes in it

#### Scenario: Ignored files do not count
- **WHEN** a gitignored folder holds `.ts` files
- **THEN** the check does not report them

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
