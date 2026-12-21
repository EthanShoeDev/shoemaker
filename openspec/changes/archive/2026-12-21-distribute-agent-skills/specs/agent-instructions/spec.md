## ADDED Requirements

### Requirement: Agents learn where the repo differs from the effect skill
When sync writes the `effect` skill, the generated AGENTS.md SHALL carry a shoemaker region listing where the repo differs from it: deterministic `package/path/Name` error tags, named service classes instead of `export * as` self-exports, no dotenv files or `ConfigProvider.fromDotEnv`, and lint from `shoemaker-oxlint-config` instead of the pack its `LINT.md` describes.

#### Scenario: Region follows the skill
- **WHEN** sync writes AGENTS.md for a repo whose config turns the `effect` skill off
- **THEN** AGENTS.md has no `effect-skill` region
