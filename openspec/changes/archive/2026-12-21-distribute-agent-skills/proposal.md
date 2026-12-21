# Proposal

## Why

Kit Langton's skills (`effect`, `api-design`, `first-principles`, `decisions`, `catch-up`, `pr-brief`, `simplify`) are installed in this repo by hand, and the board skill tells users to copy it out of `node_modules`. A repo made by shoemaker gets neither, and nothing keeps a copy current. Skills must stay project-local: never in `~/.claude`, `~/.agents` or `~/.codex`.

Kit's `effect` skill also teaches a few things shoemaker repos do differently (error tags, module style, dotenv, its own lint pack), so an agent that follows it fights the lint rules.

## What Changes

- A skills catalog in the CLI. Kit's skills are vendored by `bun run update:agent-skills`, which checks every file against the SHA-256 his site's `skills.json` lists; the board skill is vendored from `packages/board/skills/`. The weekly update PR refreshes them with the version pins.
- `sync` writes each skill into the repo's own `.agents/skills` and `.claude/skills` (owned files, recorded in the lock). Each skill names the folders it goes to: `simplify` goes only to `.agents/skills`, so Claude Code keeps its built-in `/simplify`.
- Kit's skills go to every repo with the agents feature; the board skill to repos that depend on `shoemaker-board`. A new optional config key, `skills: { <name>: boolean }`, turns one off or on.
- AGENTS.md gains a shoemaker region listing where the repo differs from the `effect` skill, written when that skill is.
- `sync` deletes a skill file it wrote and no longer writes, if nobody edited it; an edited one is left and reported, as orphans are today.
- `doctor` reports an edited copy of a skill `sync` writes.

## Capabilities

### New Capabilities

- `shared-agent-skills`: the skills shoemaker distributes, where they go, and how they stay current.

### Modified Capabilities

- `agent-instructions`: AGENTS.md says where the repo differs from the `effect` skill.

## Impact

- **CLI**: a `generators/skills/` area, `config/schema.ts` (`skills`), `engine/plan.ts` (pruning), `engine/types.ts` (`installed` in the generator context), `commands/doctor.ts`, `generators/root/agents.ts`.
- **Scripts**: `scripts/update-agent-skills.ts`, `update-versions.ts` and its workflow.
- **This repo**: its skills are rewritten by the script; AGENTS.md gains the same differences section by hand (it has no `shoemaker.config.ts`).
- **Other repos**: the next sync adds the skills and the AGENTS.md region. A repo that already copied one of these skills by hand sees it as untracked until `sync --force`.
