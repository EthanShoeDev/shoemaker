---
'shoemaker': patch
---

Sync writes agent skills into the repo. With `features.agents`, Kit Langton's
skills (`effect`, `api-design`, `first-principles`, `decisions`, `catch-up`,
`pr-brief`, and `simplify`, which goes only to `.agents/skills` so Claude Code
keeps its own `/simplify`) land in `.agents/skills` and `.claude/skills`, and
board's skill does too in a repo that depends on `shoemaker-board`. AGENTS.md
gains an `effect-skill` region saying where the repo differs from the
`effect` skill. `skills: { <name>: false }` in `shoemaker.config.ts` turns one
off; `true` turns one on.

Sync now deletes a file in a skill folder that it wrote and no longer writes,
if nobody edited it. `doctor` reports an edited copy of a skill sync writes.

Existing repos: `bun run shoemaker:sync` adds the skills and the region. Then:

1. If sync reports a skill file as untracked or a conflict, the repo already
   holds its own copy (board's README used to say to copy it in). Compare the
   two. Move anything the repo added into AGENTS.md's Project notes, then run
   `bun run shoemaker:sync --force '.claude/skills/<name>/**' --force '.agents/skills/<name>/**'`.
2. If the repo has `.claude/skills/simplify/` from an earlier copy of Kit's
   skills, delete it, so Claude Code's built-in `/simplify` comes back.
3. If the repo keeps Kit's skills in `.rulesync/skills/`, delete them there and
   run `bun run agents:sync`: sync owns them now.
4. Run `bunx shoemaker doctor` and fix any agent-skills finding.
