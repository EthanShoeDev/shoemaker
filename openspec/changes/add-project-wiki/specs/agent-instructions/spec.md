# Spec Delta

## ADDED Requirements

### Requirement: Agents learn to read and update the wiki
For a repo with a wiki, the generated AGENTS.md SHALL carry a wiki region that tells agents to read `wiki/llms.txt` before opening pages, to update the pages their change makes wrong before calling a task done, to run `wiki check`, and to re-verify a stale page only after reading what changed in its sources.

#### Scenario: Repo with a wiki
- **WHEN** sync runs for a config with `wiki`
- **THEN** AGENTS.md has a wiki region naming `wiki/llms.txt`, `wiki check` and `wiki verify`

#### Scenario: Repo without a wiki
- **WHEN** sync runs for a config without `wiki`
- **THEN** AGENTS.md has no wiki region
