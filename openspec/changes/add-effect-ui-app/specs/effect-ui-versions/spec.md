# Spec Delta

## Purpose

Defines how a generated repo pins Effect UI, which is published only as per-commit snapshots, to one commit across all its packages, and how coding agents in that repo find the Effect UI guide for that commit.

## ADDED Requirements

### Requirement: One Effect UI commit per repo
Every `@effect/ui*` dependency a generated repo receives SHALL be a snapshot of the same Effect UI commit, taken from shoemaker's version pins, never `latest` or an npm range.

#### Scenario: Web and native agree
- **WHEN** a repo has an `effect-ui` app and an `effect-ui-native` app
- **THEN** every `@effect/ui`, `@effect/ui-devtools` and `@effect/ui-native` entry names a snapshot of one commit

### Requirement: Effect UI never resolves from npm
When a repo has an Effect UI app, its generated root manifest SHALL override `@effect/ui` to the pinned snapshot, so a package that peers on `@effect/ui` gets that snapshot and nothing is fetched from npm under that name.

#### Scenario: Peer of a snapshot package
- **WHEN** a repo with an `effect-ui` app is installed
- **THEN** the lockfile holds exactly one `@effect/ui`, the pinned snapshot

### Requirement: Snapshot pins move by hand
The weekly version update SHALL leave the Effect UI snapshot pins where they are. A pin SHALL move only by editing the one commit shoemaker's pins are built from, which moves every Effect UI package together.

#### Scenario: Weekly version update
- **WHEN** the weekly version update moves npm pins
- **THEN** the Effect UI snapshot pins are unchanged

### Requirement: Agents read the guide for the installed commit
When a repo has an Effect UI app and agent files are enabled, the generated `AGENTS.md` SHALL tell agents to read `node_modules/@effect/ui/AGENTS.md`, the guide that ships with the installed snapshot, before writing Effect UI code.

#### Scenario: Agent instructions
- **WHEN** a repo with an `effect-ui` or `effect-ui-native` app and `features.agents` syncs
- **THEN** `AGENTS.md` names `node_modules/@effect/ui/AGENTS.md` as the Effect UI guide

#### Scenario: No Effect UI app
- **WHEN** a repo with no Effect UI app syncs
- **THEN** `AGENTS.md` does not mention Effect UI
