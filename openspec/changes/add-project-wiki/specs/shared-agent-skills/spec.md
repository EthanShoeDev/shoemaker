# Spec Delta

## MODIFIED Requirements

### Requirement: Sync writes shoemaker's skills into the repo
For a repo with the agents feature, sync SHALL write each skill the catalog enables into the repo's own skill folders, as owned files recorded in the lock, and never into a home directory or user scope. Kit Langton's skills SHALL be enabled by default; the board skill SHALL be enabled when the repo depends on `shoemaker-board`, and the wiki skill when it depends on `shoemaker-wiki`.

#### Scenario: A new repo gets the skills
- **WHEN** sync runs for a config with the agents feature
- **THEN** `.claude/skills/effect/SKILL.md` and `.agents/skills/effect/SKILL.md` exist with the vendored text, and the lock records them

#### Scenario: Board's skill follows its package
- **WHEN** a workspace depends on `shoemaker-board`
- **THEN** sync writes the board skill, and does not without that dependency

#### Scenario: Wiki's skill follows its package
- **WHEN** a repo depends on `shoemaker-wiki`
- **THEN** sync writes `.claude/skills/wiki/SKILL.md` and `.agents/skills/wiki/SKILL.md`, and does not without that dependency
