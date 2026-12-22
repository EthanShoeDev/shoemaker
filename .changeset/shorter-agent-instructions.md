---
'shoemaker': patch
'shoemaker-wiki': patch
---

Shorter agent instructions. The generated `AGENTS.md` drops general advice, the
`git stash` ban and repeated rules, and `sync` rewrites its regions. What only
some tasks need moved out of it: defining and publishing secrets to a new
`secrets` skill (written with `secrets: 'infisical'`), and importing an MCP
server or skill to shoemaker's README. The `wiki` skill no longer asks for an
`AGENTS.md` line per lesson.

`api-design` and `first-principles` are no longer written by default. `sync`
deletes the copies it wrote unless they were edited. To keep them, set
`skills: { 'api-design': true, 'first-principles': true }` in
`shoemaker.config.ts` before syncing.
