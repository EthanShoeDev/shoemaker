---
'shoemaker': patch
---

Share project MCP servers and skills across Claude Code, Antigravity CLI and
Codex with `features.agentToolingSync`. Sources live in `.rulesync/`
(`mcp.jsonc` and `skills/<name>/`). `bun run agents:sync` uses the pinned
Rulesync to write `.mcp.json`, `.agents/mcp_config.json`, `.codex/config.toml`,
`.claude/skills/` and `.agents/skills/`. `bun run agents:check` runs in the root
lint check: it fails on stale harness files and on server IDs that differ
between the source and any harness (`shoemaker check agent-mcp`). New repos
with `agents` get it. The Cloudflare observability server moves into a
shoemaker region of `.rulesync/mcp.jsonc`. `shoemaker doctor` now reads the
Rulesync source and every harness's MCP config for literal credentials.

A config without the option keeps the previous `.mcp.json` behavior. To adopt it
in an existing repo:

1. **Config.** In `shoemaker.config.ts`, with `features.agents` on, set
   `features.agentToolingSync: true`.
2. **Sync.** Run `bunx shoemaker sync`, then `bun install`. Sync writes
   `rulesync.jsonc`, `.rulesync/mcp.jsonc` and the `agents:*` scripts. It
   stops managing `.mcp.json` but leaves the file as it is, for the import.
   If the repo already has a `rulesync.jsonc`, sync reports it: merge
   shoemaker's targets (`claudecode`, `antigravity-cli`, `codexcli`) and
   settings into it, then rerun with `--force rulesync.jsonc`. Do not run
   `bun run agents:sync` yet: it overwrites the harness files you are about to
   import.
3. **Import.** Do this for each harness that has project MCP servers or skills
   (`claudecode`: `.mcp.json` and `.claude/skills/`; `antigravity-cli`:
   `.agents/mcp_config.json`; `codexcli`: `.codex/config.toml` and
   `.agents/skills/`). Import each one into a scratch folder of its own:

   ```sh
   repo=$PWD scratch=$(mktemp -d)
   (cd "$scratch" && "$repo/node_modules/.bin/rulesync" import \
     --targets codexcli --features mcp,skills --output-root "$repo")
   ```

   Use `--features mcp` for `antigravity-cli`: its skills are `codexcli`'s.
4. **Review and merge.** Run `diff -ru .rulesync "$scratch/.rulesync"` for each
   scratch folder, and diff the scratch folders' `mcp.jsonc` against each other.
   - Add each server to `mcpServers` in `.rulesync/mcp.jsonc`, after the
     `shoemaker:end mcp-servers` line, with a comma after each one. Leave out
     `cloudflare-observability`: it is in the region.
   - When harnesses define one server differently, keep the shared fields in
     `mcpServers`, and put a harness's own version under the same ID in its
     `claudecode`, `antigravity-cli` or `codexcli` block. Ask the person when
     it is unclear which definition is right.
   - Move each skill folder into `.rulesync/skills/`, except `openspec-*`
     (shoemaker writes those).
   - Never copy a credential's value: reference it as `${VAR}`, or list it in
     `envVars` for Codex. Never print one.
5. **Generate.** Run `bun run agents:sync --dry-run`, then `bun run
   agents:sync`. Review the diff of the harness files. Rulesync drops comments
   from `.codex/config.toml`, so move any MCP comments into `.rulesync/mcp.jsonc`.
   Also check that Codex's other settings are still there.
6. **Check and commit.** `bun run agents:check`, `bunx shoemaker sync --check`
   and `bunx shoemaker doctor` pass. Commit `.rulesync/`, `rulesync.jsonc` and
   the harness files together.

To stop, set `agentToolingSync: false` and sync. The check goes, and every file
stays. If sync then reports `.mcp.json` as untracked (its formatting differs),
rerun with `--force .mcp.json`, which keeps every server.
