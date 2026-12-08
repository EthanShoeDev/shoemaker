# Spec Delta

## MODIFIED Requirements

### Requirement: Root tsconfig covers every root-level folder
The root tsconfig SHALL include every TypeScript file outside the workspace packages, in any folder at any depth. It SHALL exclude the workspace package folders, which check themselves, and the root's build output. Dependency folders and dot-folders stay out.

#### Scenario: A new root folder is typechecked
- **WHEN** a developer adds `infra/github.ts` (or `scripts/deep/tool.ts`) to a generated repo with a type error in it
- **THEN** the root `typecheck` task fails on that file without any config change

#### Scenario: Packages are not checked twice
- **WHEN** the root typecheck runs
- **THEN** it does not include any file under a workspace package folder (`apps/*`, `packages/*`)

#### Scenario: Dependencies and tool state stay out
- **WHEN** `node_modules/`, `.alchemy/` or another dot-folder holds `.ts` files
- **THEN** the root typecheck does not include them

### Requirement: Root lint covers what the root typecheck covers
The root lint check and fix commands SHALL lint every file the root tsconfig includes, and no file inside a workspace package.

#### Scenario: Lint reaches a new root folder
- **WHEN** `infra/github.ts` breaks a lint rule
- **THEN** the root `oxlint:check` task fails on it

### Requirement: Root task inputs match root coverage
The task runner's inputs for the root typecheck and lint tasks SHALL include every root TypeScript file the root tsconfig covers, for both turbo and nx. A change to any of them SHALL invalidate the cached result.

#### Scenario: Cache misses on a nested root file
- **WHEN** the root typecheck has a cached pass and a developer edits `infra/github.ts`
- **THEN** the next root typecheck runs again instead of replaying the cached pass

### Requirement: Stack files are knip entry points
When the repo has alchemy stacks outside `alchemy.run.ts`, knip SHALL treat each stack file as an entry point. Knip SHALL NOT report a stack file as unused.

#### Scenario: Credentials stack is not reported unused
- **WHEN** the repo has `infra/github.ts` and nothing imports it
- **THEN** `knip:check` passes
