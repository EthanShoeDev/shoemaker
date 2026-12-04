# project-agent-tooling Specification

## Purpose

Publish a repository's shared MCP servers and skills to Claude Code, Antigravity CLI, and Codex from sources checked into that repository.

## Requirements

### Requirement: Shoemaker provisions the project-local workflow
New repositories scaffolded with the agents feature SHALL include a pinned project dependency and Bun scripts for agent tooling generation and drift checks. An existing repo SHALL adopt the workflow through an explicit config choice. The workflow SHALL use repository-scoped sources and outputs and leave harness trust and login to each harness.

#### Scenario: Scaffold an agents-enabled repo
- **WHEN** Shoemaker initializes a new repo with agents enabled
- **THEN** it provisions the generator configuration, sources, and scripts and lists the command to publish the initial outputs after dependency installation

#### Scenario: Upgrade without adopting
- **WHEN** an existing config lacks the agent tooling sync option
- **THEN** upgrading and running ordinary Shoemaker sync retains its previous MCP and skills behavior

### Requirement: The default targets are the three selected harnesses
The default project configuration SHALL explicitly select Claude Code, Antigravity CLI, and Codex for agent tooling sync.

#### Scenario: Other harnesses are available
- **WHEN** the user runs agent sync with the default configuration and Rulesync supports additional targets
- **THEN** agent sync generates files only for Claude Code, Antigravity CLI, and Codex

### Requirement: Shared MCP declarations reach all three harnesses
The workflow SHALL read checked-in shared declarations from `.rulesync/mcp.jsonc` and publish supported servers in each harness's native project format. Unrelated Codex configuration values SHALL survive generation. The shared declarations SHALL support harness-specific server configuration for settings with no portable equivalent.

#### Scenario: Publish standard MCP transports
- **WHEN** the source contains a portable stdio server and a Streamable HTTP server and the user runs `bun run agents:sync`
- **THEN** both servers are available in `.mcp.json`, `.agents/mcp_config.json`, and `.codex/config.toml` using the native schemas

#### Scenario: Publish the Cloudflare default
- **WHEN** a repo enables agent tooling sync and its stack registers Cloudflare
- **THEN** the generated MCP source includes Shoemaker's Cloudflare observability server and agent sync publishes it to all three harnesses

### Requirement: Shared skills include their supporting files
The workflow SHALL publish skill folders from `.rulesync/skills/` to `.claude/skills/` and `.agents/skills/`, including supported companion assets. The two skill directories SHALL be usable from a fresh Git checkout. Generation SHALL preserve unrelated skill folders, including Shoemaker-managed OpenSpec skills.

#### Scenario: Publish a skill
- **WHEN** a shared skill with a reference document is synchronized
- **THEN** Claude Code loads the skill from its own directory and Codex and Antigravity CLI load it from the shared directory, each with the reference document available

### Requirement: A read-only check detects drift
Running `bun run agents:check` SHALL return nonzero for missing or stale generated MCP entries or files of an active shared skill. The generated root lint check SHALL run it locally and in CI for repositories using the feature. `bun run agents:sync --dry-run` SHALL preview generation without writing project files.

#### Scenario: Native MCP config changes
- **WHEN** a developer adds a server directly to a managed native MCP file without adding it to the source
- **THEN** the check reports drift and leaves the working tree untouched

#### Scenario: Outputs match the source
- **WHEN** the repository has the current generated output and its inputs are unchanged
- **THEN** the check succeeds and repeating generation produces the same tracked contents

### Requirement: Root lint enforces project MCP server parity
Each of the three native project MCP maps SHALL declare exactly the server IDs in the shared source. Harness-specific fields SHALL be allowed for the same server ID. The read-only lint check SHALL identify the config path and missing or extra IDs.

#### Scenario: Generated output omits a server on one harness
- **WHEN** a harness-specific override omits a server that the shared source declares
- **THEN** local and CI root lint fail and name the missing server and its native config path, even if regeneration would leave that config as written

#### Scenario: Native representations differ
- **WHEN** the three maps declare the same shared server IDs using their generated native field names and override values
- **THEN** the difference in representation passes the check

### Requirement: Existing native tooling can be adopted
Shoemaker SHALL document a reviewable import workflow for an MCP declaration or skill added in any of the three harnesses. Candidate imports SHALL be reviewable before replacing shared definitions, including when two harnesses define the same server or skill differently. An ordinary Shoemaker sync during adoption SHALL leave native files available to import.

#### Scenario: Add from a harness
- **WHEN** a user adds a skill through Claude Code or an MCP server through Antigravity CLI or Codex
- **THEN** they can bring the new item into the checked-in source and publish it to the other harnesses with the documented workflow

### Requirement: Credentials stay out of checked-in declarations
The workflow SHALL leave credential references for the harness or its subprocess to resolve at runtime. Shoemaker doctor SHALL check the project MCP sources and all three native server maps for known literal credential patterns, reporting field locations without echoing values.

#### Scenario: A config contains a literal token
- **WHEN** a tracked Rulesync MCP source or native MCP server map contains a recognized literal credential
- **THEN** doctor identifies the file and field without revealing the credential
