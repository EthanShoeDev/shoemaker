# effect-ui-versions Specification

## Purpose

Defines how a generated repo gets Effect UI, which ships inside `effect` with its native renderer and devtools released alongside, how coding agents in that repo find the Effect UI guide for the installed version, and the lint rules both Effect UI kinds share.

## Requirements

### Requirement: Effect UI comes from effect
A generated Effect UI app SHALL import Effect UI from `effect` (`effect/ui`, `effect/ui/html`, `effect/ui/testing`) and SHALL NOT depend on `@effect/ui` or `@effect/ui-kit`. `@effect/ui-native` and `@effect/ui-devtools` SHALL be pinned to `effect`'s version and held there by the root overrides with the rest of the Effect family.

#### Scenario: Web and native agree
- **WHEN** a repo has an `effect-ui` app and an `effect-ui-native` app
- **THEN** `effect`, `@effect/ui-native` and `@effect/ui-devtools` resolve to one version, and no `@effect/ui` or `@effect/ui-kit` is installed

#### Scenario: Weekly version update
- **WHEN** the weekly version update moves `effect`
- **THEN** `@effect/ui-native` and `@effect/ui-devtools` move with it, and only once both exist at the new version

### Requirement: Agents read the guide for the installed version
When a repo has an Effect UI app and agent files are enabled, the generated `AGENTS.md` SHALL tell agents to read the Effect UI section of the installed `effect`'s `AGENTS.md`, and the topic guides it links, before writing Effect UI code. Bun installs `effect` under each app, so it SHALL name the path in each Effect UI app.

#### Scenario: Agent instructions
- **WHEN** a repo with an `effect-ui` or `effect-ui-native` app and `features.agents` syncs
- **THEN** `AGENTS.md` names `apps/<name>/node_modules/effect/AGENTS.md` for each Effect UI app

#### Scenario: No Effect UI app
- **WHEN** a repo with no Effect UI app syncs
- **THEN** `AGENTS.md` does not mention Effect UI

### Requirement: Lint accepts Effect UI code
When a repo has an `effect-ui` or `effect-ui-native` app, its generated lint config SHALL accept Effect UI's API and naming: it SHALL NOT reject a call because Effect UI marks the API unstable, and it SHALL accept a PascalCase module name named after the component it exports (`App.ts`) beside kebab-case names. Repos without an Effect UI app SHALL lint as before.

#### Scenario: Fresh Effect UI starter
- **WHEN** a repo with an Effect UI app is generated and linted
- **THEN** no finding reports an unstable Effect UI API or the file name `App.ts`

#### Scenario: No Effect UI app
- **WHEN** a repo with only a `tanstack-start` app syncs
- **THEN** its lint config is unchanged
