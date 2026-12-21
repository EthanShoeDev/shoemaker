# agent-instructions Specification

## Purpose

Defines what a generated repo's AGENTS.md tells coding agents about the tooling shoemaker generates, so agents put files where the user wants and raise tooling conflicts instead of working around them silently.

## Requirements

### Requirement: Agents learn that coverage is automatic
The generated AGENTS.md tooling region SHALL state that every TypeScript file in the repo is typechecked, linted and dead-code checked wherever it sits, and that a new folder needs no config. It SHALL name `ts-coverage` as the check that enforces this.

#### Scenario: Tooling region states coverage
- **WHEN** sync writes AGENTS.md
- **THEN** its tooling region says new folders of TypeScript are checked without config changes

### Requirement: Generated tooling never relocates user files
The generated AGENTS.md SHALL tell agents not to move or rename the user's files to fit generated tooling. When generated tooling blocks what the user asked for, the agent says so before working around it. The guidance SHALL give the ways forward in order: an option in `shoemaker.config.ts`, then listing the file in `unmanaged` (saying that the file stops receiving updates).

#### Scenario: Tooling region states the rule
- **WHEN** sync writes AGENTS.md
- **THEN** its tooling region tells agents to keep the user's chosen file locations and to report a tooling blocker up front, with the `shoemaker.config.ts` then `unmanaged` order

### Requirement: Agents learn where to edit shared skills and MCP servers
For repositories using project agent tooling sync, the generated AGENTS.md tooling region SHALL identify the shared source paths, the generation and drift check commands, and the project-local import workflow for native additions. It SHALL direct agents to check in both the source and generated files.

#### Scenario: Tooling region documents agent tooling sync
- **WHEN** Shoemaker writes AGENTS.md for a repo with agent tooling sync enabled
- **THEN** the tooling region directs agents to `.rulesync/mcp.jsonc` and `.rulesync/skills/`, names `bun run agents:sync` and the root lint check's `bun run agents:check`, and points to the documented import steps

### Requirement: Agents learn where the repo differs from the effect skill
When sync writes the `effect` skill, the generated AGENTS.md SHALL carry a shoemaker region listing where the repo differs from it: deterministic `package/path/Name` error tags, named service classes instead of `export * as` self-exports, no dotenv files or `ConfigProvider.fromDotEnv`, and lint from `shoemaker-oxlint-config` instead of the pack its `LINT.md` describes.

#### Scenario: Region follows the skill
- **WHEN** sync writes AGENTS.md for a repo whose config turns the `effect` skill off
- **THEN** AGENTS.md has no `effect-skill` region
