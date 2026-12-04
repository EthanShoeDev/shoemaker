# Design

## Context

Shoemaker currently merges its Cloudflare observability default into `.mcp.json` when agents are enabled. The OpenSpec generator owns specific skills in `.agents/skills/` and `.claude/skills/`. Ordinary `shoemaker sync` renders these files through its lock and conflict checks. Generated CI runs `shoemaker sync --check` after installing the project dependencies.

## Goals / Non-Goals

Keep shared definitions reviewable in Git and make the three native harness configurations usable from a checkout. The workflow covers project MCP declarations and skills. Harness rules, hooks, permissions, plugin installs, and account-level configuration are outside its scope.

## Decisions

### Use the project-installed Rulesync CLI

Rulesync already ships project adapters for `claudecode`, `antigravity-cli`, and `codexcli`, project import, per-harness MCP overrides, and read-only drift checks. Pin a release with that support in `versions.ts` and use the generated Bun catalog and root dev dependency. Use the upstream CLI for conversion and generation. Vercel's `skills` is complementary for obtaining skills, and its project layout confirms the shared root. `project-mcp-sync` demonstrates field-level conversion and identifies credentials and transports that need special handling, with coverage for two of the three harnesses. [Rulesync supported tools](https://rulesync.dyoshikawa.com/reference/supported-tools.html), [Vercel skills agent paths](https://github.com/vercel-labs/skills/blob/main/docs/agents.md), [project-mcp-sync conversion policy](https://github.com/seungyeop-lee/project-mcp-sync/blob/main/docs/behavior.md)

Use a generated project config that explicitly names the three targets below and their features. Avoid wildcard targets and startup detection so installing another harness, or upgrading Rulesync to a broader catalog, adds zero default output paths. Use one writer for `.agents/skills/` to avoid two adapters emitting different frontmatter into the same file. Codex can still emit its optional skill sidecar there.

| Harness | MCP output | Skill path |
| --- | --- | --- |
| Claude Code | `.mcp.json`, with `mcpServers` | `.claude/skills/`, written by the Claude adapter |
| Antigravity CLI | `.agents/mcp_config.json`, with `mcpServers` and `serverUrl` for remote endpoints | `.agents/skills/`, shared with Codex |
| Codex | `.codex/config.toml`, with `mcp_servers` | `.agents/skills/`, written by the Codex adapter |

[Claude MCP docs](https://code.claude.com/docs/en/mcp), [Claude skill docs](https://code.claude.com/docs/en/skills), [Antigravity MCP docs](https://antigravity.google/docs/mcp), [Antigravity customization paths](https://antigravity.google/docs/customization-discovery/), [Codex MCP docs](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), [Codex skill docs](https://learn.chatgpt.com/docs/build-skills)

### Give the shared source and native files distinct owners

A project keeps its MCP entries in `.rulesync/mcp.jsonc` and skills with their supporting files in `.rulesync/skills/<name>/`. Use a Shoemaker-managed region inside the canonical `mcpServers` map for generated defaults. The region exists even when empty so that enabling or removing a provider can add or retract its generated entry without replacing project entries. Retire Shoemaker's legacy MCP merge ownership when enabling the feature while retaining the native file for import. Keep OpenSpec-owned skill directories out of the import set and keep those names reserved for Shoemaker. Rulesync generates the native MCP maps and shared skill copies. Codex configuration outside its MCP table stays project-owned.

Use `bun run agents:sync` for generation and its `--dry-run` for a preview. Keep the existing Shoemaker command responsible for provisioning Rulesync config, scripts, and the managed source region. This keeps Shoemaker upgrades independent of whether the project's dev dependencies are already installed. Add initial generation to the post-install instructions from `init`. Configure project scope and project input/output roots in the generated commands. Publish the native files in Git so startup has no dependency installation step.

### Import native additions into a reviewable location

Rulesync's import reads one target at a time and writes to `.rulesync/` in its current directory. For migration or a subsequent harness-native edit, import from each relevant project configuration into a separate scratch working directory using the pinned executable and the project as the native read root. Review each imported server and skill directory. Merge only the intended changes, using Rulesync's harness override blocks when configurations differ. For Codex and Antigravity skills the shared directory is one input. This workflow gives a repo with existing native files a way to adopt the convention and supports a user who adds a server in a harness UI. It does not infer winners across conflicting definitions. [Rulesync import reference](https://rulesync.dyoshikawa.com/reference/cli-commands.html#import-command), [Rulesync file formats](https://rulesync.dyoshikawa.com/reference/file-formats.html)

### Check project outputs and credentials

Configure Rulesync to own the three MCP maps, including removal of entries deleted from the canonical source. Keep `preserveUnownedMcpServers` disabled so a Codex-only native addition counts as drift. Leave the broad skill deletion sweep disabled to protect OpenSpec skills and independently installed skills. A retired skill or companion asset requires deliberate removal of the obsolete native copies. The upstream check covers missing or modified outputs for active shared skills and MCP map drift.

Make `agents:check` a dependency of the generated `lint:check:root` task for both Turbo and Nx. The existing generated CI lint job already invokes that task, including on changes outside a workspace package. Local lint and CI use the same read-only check.

Have `agents:check` run a Shoemaker parity check through the existing `shoemaker check` entry point and Rulesync's project generation check. Parity compares the exact server IDs in each native map against the shared `mcpServers` keys. A harness override can adjust how an existing server is declared while retaining its ID. A missing, extra, or renamed server fails even if Rulesync considers its generated files current. Treat absent files or absent maps as empty when checking the ID set and fail on invalid syntax or a malformed map. Report the missing and extra IDs with the native file path. Rulesync checks that each server's native representation matches its generated definition, including approved harness overrides and native field names. Parity is scoped to declarations in the repo, so it does not depend on a user's personal settings or server availability.

Extend the existing Cloudflare MCP and secret checks in doctor. Read canonical and native JSON/JSONC maps and Codex TOML using the project's Bun TOML support. For Codex inspect only the MCP table. Include canonical harness override maps. Keep the existing detector's field-only diagnostics and check environment references as declarations. The check does not need a harness installation or a network connection to an MCP server. [Rulesync check and deletion semantics](https://rulesync.dyoshikawa.com/reference/cli-commands.html#generate-command), [Rulesync Codex MCP behavior](https://rulesync.dyoshikawa.com/reference/file-formats.html)

## Risks / Trade-offs

- Harness-native edits require a reviewed import before generation. Rulesync owns the generated MCP maps and can replace edits to a managed skill. Use the preview before applying and surface the import workflow in the README and generated AGENTS.md.
- Transport, authentication, and tool restrictions can differ. Keep shared defaults to documented portable forms, review conversion warnings and native output, and use per-harness overrides when behavior differs. For example, Codex uses named environment variables for HTTP headers and Antigravity CLI uses Streamable HTTP for the shared remote case. The generator does not log in or configure approval settings. [Rulesync MCP formats](https://rulesync.dyoshikawa.com/reference/file-formats.html), [Codex MCP docs](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), [Antigravity MCP docs](https://antigravity.google/docs/mcp)
- Rulesync can reserialize native config, including dropping TOML comments. Review the first generated diff and keep shared MCP comments in the source. Check that non-MCP Codex values survive. [Rulesync generation reference](https://rulesync.dyoshikawa.com/reference/cli-commands.html#generate-command)

## Migration Plan

1. For existing repositories, set `features.agentToolingSync` to `true` alongside `agents`, sync Shoemaker's project configuration, and install the pinned dependency. Existing configurations without the option stay on the previous workflow. Fresh init writes the option when agents are enabled.
2. Review the three native MCP maps and both skill roots, import into scratch sources as needed, and merge project definitions without duplicating the Cloudflare default or the OpenSpec skills. Where the repo already has a Rulesync config, review and integrate the three targets and source marker before the first generation.
3. Preview and run agent sync. Review the generated files, verify agent check and Shoemaker sync check pass, and commit source and outputs together.
4. To stop enforcement, disable the feature and sync Shoemaker's project configuration. Keep the last published native definitions available for manual upkeep.
