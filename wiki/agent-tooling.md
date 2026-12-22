---
title: Agent tooling
description: How a generated repo shares MCP servers and skills between coding agents, and how to import one added through a harness.
order: 8
sources: packages/cli/src/generators/skills/catalog.ts
verified: e1495f2d4f50b1b3719f8919f4a5f504be6994db
---

# Agent tooling

With `features.agentToolingSync`, `Claude Code`, `Antigravity CLI` and `Codex` share
one set of MCP servers and skills. Edit them in `.rulesync/` (`mcp.jsonc` and
`skills/<name>/`), then:

```sh
bun run agents:sync --dry-run   # preview
bun run agents:sync             # write each harness's own files
```

Commit both the sources and the written files. The root lint check runs
`agents:check`, which fails when they differ. Removing a server removes it
everywhere, but a removed skill leaves copies in `.claude/skills/` and
`.agents/skills/` to delete by hand.

To stop using it, set the option to `false` and sync: the check goes, and
every file stays.

## Importing a server or skill

A server or skill added through a harness (`claude mcp add`, `codex mcp add`,
Antigravity's MCP settings) is overwritten by the next `agents:sync`. Import
it into `.rulesync/` first, one harness at a time:

1. Import into a scratch folder, naming the harness (`claudecode`,
   `antigravity-cli` or `codexcli`; skills from `.agents/skills/` come in
   through `codexcli`):

   ```sh
   repo=$PWD scratch=$(mktemp -d)
   (cd "$scratch" && "$repo/node_modules/.bin/rulesync" import \
     --targets codexcli --features mcp,skills --output-root "$repo")
   diff -ru .rulesync "$scratch/.rulesync"
   ```

2. Review the diff: keep what is new, and compare a server or skill whose name
   both sides define differently. Skills `shoemaker sync` writes come along
   too: never move those into `.rulesync/`.
3. Copy what you keep into `.rulesync/` (a harness-only difference into that
   harness's block), then run `bun run agents:sync --dry-run`,
   `bun run agents:sync` and `bun run agents:check`.

## Skills

With `features.agents`, sync writes these skills into the repo:

| Skill | When |
| --- | --- |
| `effect`, `decisions`, `catch-up`, `pr-brief`, `simplify` ([Kit Langton's](https://skills.kitlangton.com)) | always |
| `api-design`, `first-principles` (also Kit's) | when `skills` turns them on |
| `secrets` | with `secrets: 'infisical'` |
| `board`, `wiki` | in a repo that depends on `shoemaker-board` or `shoemaker-wiki` |

`skills` in `shoemaker.config.ts` turns any of them off or on. Don't edit the
copies: put the repo's own rules in AGENTS.md, and `doctor` reports an edited
one. `simplify` isn't written for `Claude Code`, which has its own.
