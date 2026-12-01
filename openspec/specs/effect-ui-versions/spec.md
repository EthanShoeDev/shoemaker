# effect-ui-versions Specification

## Purpose

Defines how a generated repo pins Effect UI, which is published only as per-commit snapshots, to one commit across all its packages, how coding agents in that repo find the Effect UI guide for that commit, and the lint rules both Effect UI kinds share.

## Requirements

### Requirement: One Effect UI commit per repo
Every `@effect/ui*` package a generated repo receives, as a dependency or through an override, SHALL be a snapshot of the same Effect UI commit, taken from shoemaker's version pins, never `latest` or an npm range.

#### Scenario: Web and native agree
- **WHEN** a repo has an `effect-ui` app and an `effect-ui-native` app
- **THEN** every `@effect/ui`, `@effect/ui-devtools`, `@effect/ui-kit` and `@effect/ui-native` entry names a snapshot of one commit

### Requirement: Effect UI never resolves from npm
When a repo has an Effect UI app, its generated root manifest SHALL override `@effect/ui` to the pinned snapshot, so a package that peers on `@effect/ui` gets that snapshot and nothing is fetched from npm under that name. When it has an `effect-ui` app, it SHALL also override `@effect/ui-kit`, which `@effect/ui-devtools` requires as a peer, though no generated app depends on it.

#### Scenario: Peer of a snapshot package
- **WHEN** a repo with an `effect-ui` app is installed
- **THEN** the lockfile holds exactly one `@effect/ui`, the pinned snapshot

#### Scenario: Devtools' peer
- **WHEN** a repo with an `effect-ui` app is installed
- **THEN** `@effect/ui-kit` resolves to the pinned snapshot, and the install fetches nothing from npm under an `@effect/ui*` name

### Requirement: Snapshot pins move by hand
The weekly version update SHALL leave the Effect UI snapshot pins where they are, and SHALL NOT look them up on npm, where the names may not exist. A pin SHALL move only by editing the one commit shoemaker's pins are built from, which moves every Effect UI package together.

#### Scenario: Weekly version update
- **WHEN** the weekly version update moves npm pins
- **THEN** the Effect UI snapshot pins are unchanged, and the update does not fail on them

### Requirement: Agents read the guide for the installed commit
When a repo has an Effect UI app and agent files are enabled, the generated `AGENTS.md` SHALL tell agents to read `node_modules/@effect/ui/AGENTS.md`, the guide that ships with the installed snapshot, before writing Effect UI code. Bun installs `@effect/ui` under each app rather than at the root, so it SHALL name the guide's path in each Effect UI app.

#### Scenario: Agent instructions
- **WHEN** a repo with an `effect-ui` or `effect-ui-native` app and `features.agents` syncs
- **THEN** `AGENTS.md` names `node_modules/@effect/ui/AGENTS.md` as the Effect UI guide, and `apps/<name>/node_modules/@effect/ui/AGENTS.md` for each Effect UI app

#### Scenario: No Effect UI app
- **WHEN** a repo with no Effect UI app syncs
- **THEN** `AGENTS.md` does not mention Effect UI

### Requirement: Lint accepts Effect UI code
When a repo has an `effect-ui` or `effect-ui-native` app, its generated lint config SHALL accept Effect UI's API and naming: it SHALL NOT reject a call because Effect UI marks the API experimental, and it SHALL accept a PascalCase module name named after the component it exports (`App.ts`) beside kebab-case names. Repos without an Effect UI app SHALL lint as before.

#### Scenario: Fresh Effect UI starter
- **WHEN** a repo with an Effect UI app is generated and linted
- **THEN** no finding reports an experimental Effect UI API or the file name `App.ts`

#### Scenario: No Effect UI app
- **WHEN** a repo with only a `foldkit` app syncs
- **THEN** its lint config is unchanged
