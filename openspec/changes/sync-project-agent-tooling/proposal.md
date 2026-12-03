# Proposal

## Why

A skill or MCP server added to one coding harness can disappear from view when the same repo is opened in another. Shoemaker already provisions project-local agent tooling, and Rulesync supports the three harnesses these repos need.

## What Changes

- Pin Rulesync as a project dev dependency and use it to publish repo-owned MCP servers and skills to Claude Code, Antigravity CLI, and Codex. Keep the Rulesync sources and harness files in Git so a fresh checkout can use them directly.
- Default to exactly those three harnesses. Select them by name so Rulesync's broader catalog cannot grow Shoemaker's default output.
- Add `bun run agents:sync` to preview or regenerate harness files. Add `bun run agents:check` to the generated root lint workflow so local lint and CI enforce the same MCP server IDs across all three harnesses and detect stale generated files.
- Use `.rulesync/mcp.jsonc` and `.rulesync/skills/<name>/` for shared edits. Document how to review and import additions made in any of the three native configurations, including first-time adoption in existing repos.
- Enable the workflow by default for newly scaffolded repos that enable agents. Make adoption explicit in existing repos so their native files can be reviewed before the first generation.
- Publish the existing Cloudflare observability server through Rulesync when the workflow is enabled. Keep Shoemaker's OpenSpec skill generation in place and extend project MCP diagnostics to the new sources and output files.

## Capabilities

### New Capabilities

- `project-agent-tooling` covers project-local Rulesync configuration, generation, drift checks, and adoption.

### Modified Capabilities

- `agent-instructions` adds guidance for authoring, importing, and publishing shared skills and MCP declarations.

## Impact

The Shoemaker CLI's config, root generators, version catalog, Turbo and Nx lint tasks, and doctor checks are affected. Existing repos adopt through a patch changeset with migration steps. Harness approvals, credentials, and user-level installs stay with each harness.
