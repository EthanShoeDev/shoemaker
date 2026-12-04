# Spec Delta

## ADDED Requirements

### Requirement: Agents learn where to edit shared skills and MCP servers
For repositories using project agent tooling sync, the generated AGENTS.md tooling region SHALL identify the shared source paths, the generation and drift check commands, and the project-local import workflow for native additions. It SHALL direct agents to check in both the source and generated files.

#### Scenario: Tooling region documents agent tooling sync
- **WHEN** Shoemaker writes AGENTS.md for a repo with agent tooling sync enabled
- **THEN** the tooling region directs agents to `.rulesync/mcp.jsonc` and `.rulesync/skills/`, names `bun run agents:sync` and the root lint check's `bun run agents:check`, and points to the documented import steps
