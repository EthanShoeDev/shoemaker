# shared-agent-skills Specification

## Purpose

TBD - created by archiving change distribute-agent-skills. Update Purpose after archive.

## Requirements

### Requirement: Sync writes shoemaker's skills into the repo
For a repo with the agents feature, sync SHALL write each skill the catalog enables into the repo's own skill folders, as owned files recorded in the lock, and never into a home directory or user scope. Kit Langton's skills SHALL be enabled by default, except `api-design` and `first-principles`, which are general advice and SHALL be written only when `skills` names them. The board skill SHALL be enabled when the repo depends on `shoemaker-board`, and the secrets skill when the config has `secrets: 'infisical'`.

#### Scenario: A new repo gets the skills
- **WHEN** sync runs for a config with the agents feature
- **THEN** `.claude/skills/effect/SKILL.md` and `.agents/skills/effect/SKILL.md` exist with the vendored text, and the lock records them

#### Scenario: Board's skill follows its package
- **WHEN** a workspace depends on `shoemaker-board`
- **THEN** sync writes the board skill, and does not without that dependency

### Requirement: Each skill names the folders it goes to
A catalog entry SHALL list the skill folders it is written to. `simplify` SHALL go only to `.agents/skills`, so Claude Code keeps its built-in skill of that name.

#### Scenario: simplify skips Claude Code
- **WHEN** sync writes the default skills
- **THEN** `.agents/skills/simplify/SKILL.md` exists and `.claude/skills/simplify/` does not

### Requirement: A repo can turn a skill off or on
`skills` in `shoemaker.config.ts` SHALL map a catalog skill name to a boolean: `false` turns off a skill on by default, `true` turns on one that is not. An unknown name SHALL fail config validation.

#### Scenario: Turn a skill off
- **WHEN** the config has `skills: { 'catch-up': false }` and sync runs
- **THEN** the `catch-up` files sync wrote earlier, if unedited, are deleted

### Requirement: Sync removes skill files it no longer writes
A file inside a skill folder that the lock records and sync no longer generates SHALL be deleted when its content still matches the lock, and SHALL be left in place and reported as an orphan when it was edited.

#### Scenario: An edited skill is kept
- **WHEN** a skill is turned off after its SKILL.md was edited by hand
- **THEN** sync leaves the file and reports it as no longer generated

### Requirement: Vendored skills are verified and refreshed
The update script SHALL refuse a downloaded file whose SHA-256 differs from the one Kit's `skills.json` lists. The version updater SHALL refresh the vendored skills too, even when no version moves.

#### Scenario: A tampered download
- **WHEN** a downloaded skill file's hash differs from the index
- **THEN** the script fails and writes nothing

### Requirement: Doctor reports edited skill copies
With a config, doctor SHALL report a skill file sync writes that was edited since sync wrote it or differs without having been written by sync, with a fix naming the AGENTS.md project notes, the `skills` key and `sync --force`.

#### Scenario: A hand-edited effect skill
- **WHEN** `.claude/skills/effect/CONFIG.md` was edited after sync wrote it
- **THEN** doctor fails and names the path
