# Tasks

Package tasks also pass `bunx turbo run lint:check --filter=<pkg>` and `bun run test`.

## 1. Catalog and vendoring

- [x] 1.1 `generators/skills/catalog.ts` (names, source, folders, default) and `scripts/update-agent-skills.ts`, which writes `generators/skills/skills.gen.ts` from Kit's `skills.json` (hash-checked) and `packages/board/skills/`, and this repo's skill folders; verify a hash mismatch is refused and the board copy matches its source in a test
- [x] 1.2 Root script `update:agent-skills`; `update-versions` runs it and the weekly workflow commits the module and opens the PR when only skills changed

## 2. Sync

- [x] 2.1 `installed` in the generator context; `skills` in the config schema, names checked against the catalog
- [x] 2.2 The skills generator: owned files per folder, formatter-ignored; verify defaults, `simplify` only in `.agents/skills`, board only with `shoemaker-board`, and `skills` turning each off and on
- [x] 2.3 `prune` in `makePlan`; verify an untouched dropped skill file is removed and an edited one is kept as an orphan
- [x] 2.4 AGENTS.md `effect-skill` region, and the agent tooling sync section names shoemaker's skills; verify it is written only with the `effect` skill

## 3. Doctor

- [x] 3.1 Report edited and untracked skill files from the sync plan; verify both

## 4. Docs and release

- [x] 4.1 README, this repo's AGENTS.md differences section, board README install steps, changeset (patch); e2e passes with skills in every sample
