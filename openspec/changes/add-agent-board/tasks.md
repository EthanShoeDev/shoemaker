# Tasks

Tasks marked **[bim-as-code]** happen in `~/bim-as-code`'s own checkout. Tasks marked **[Ethan]** include a publish or a deploy, which agents don't run. Package tasks also pass `bunx turbo run lint:check --filter=shoemaker-board` and `bun run test`.

## 1. Package and pins

- [ ] 1.1 Add the `alchemy-preview` named catalog with the tarballs bim-as-code pins, and scaffold `packages/board` (manifest, subpaths, tsdown, turbo, vitest, `THIRD_PARTY_NOTICES`) using it; verify `bun install` resolves `beta.87` for `shoemaker-admin` and `shoemaker-edgehog`, the preview for `shoemaker-board`, and both of those packages' tests still pass. If they don't, switch to design.md decision 4's fallback and record why there.
- [ ] 1.2 Add `shoemaker-board` to the products' changesets `fixed` group and to knip's workspaces; verify `bunx changeset status` and `bunx knip` accept it.

## 2. Model and server

- [ ] 2.1 Move the domain from bim-as-code (`packages/board-domain/src`) into `.` with upstream-path headers, and its story and verify tests; verify they pass unchanged.
- [ ] 2.2 Add the command limits from design.md decision 5 and the `LimitReached` rejection; verify a test per limit, including that a stored thread exceeding a limit still loads and reads (spec: "Everything a caller can add is bounded").
- [ ] 2.3 Move the server into `/server`, splitting `Session.ts` into `BoardIdentity`, the name check in `SessionLive`, and `sharedToken` with `/api/session`; verify the moved agent tests pass, plus a test where a stub identity replaces the token and every MCP tool and CLI subcommand keeps its name.
- [ ] 2.4 Verify, with tests over the harness, that a request without credentials, or with the name `${BOARD_ACTOR}`, is refused before any aggregate is reached, and that a token from another stage is refused.

## 3. CLI, web app and skill

- [ ] 3.1 Move the CLI into `/cli` and `bin.board`; verify the moved tests, and that a refusal prints JSON on stderr with exit code 1.
- [ ] 3.2 Move the Foldkit app into the package with Foldkit and Vite as devDependencies, built into `dist/web` by the package build; verify its tests and that `bun pm pack` contains `dist/web/index.html`.
- [ ] 3.3 Move the skill to `skills/board/SKILL.md`, rewritten for a host repo (`bunx board` or the host's script, the limits, no preview warning beyond what applies); verify every command in it matches a CLI subcommand by a test that parses the skill.

## 4. Host resource

- [ ] 4.1 Write `Board` in `/alchemy`: the board Worker, the app Worker over `dist/web` with the `BOARD` binding, and the token, under the logical ids `BoardWorker`, `BoardApp` and `BoardToken`, taking an identity layer that defaults to `sharedToken`; verify by typecheck and a test that pins those ids and the `Board` and `Thread` names.
- [ ] 4.2 Prove a clean install: pack the package, install it into a scratch project with no Foldkit or Vite, and typecheck a stack that yields `Board`; verify as a test beside the package tests. Nothing is deployed.
- [ ] 4.3 Write the package README (what it is, the trial status and preview overrides, the shared token's meaning, the `Board` resource, MCP in the project's `.mcp.json`, the CLI, installing the skill project-locally, the limits, account spending limits), add the board to the root README's products table, and add a changeset; verify the README's snippets typecheck in the scratch project from 4.2.

## 5. Roadmap

- [ ] 5.1 Add the board to the roadmap as its own product (identity over admin keys next), take Alchemy's example out of the issue-tracker entry and say how issues may link to board threads, and note the shared token as the board's interim default under Agents; verify `bun run openspec validate add-agent-board --strict` passes.

## 6. Adoption

- [ ] 6.1 **[Ethan]** Publish `shoemaker-board` once by hand and trust `release.yml` for it.
- [ ] 6.2 **[bim-as-code]** Replace `packages/board-*` with the package: `Board` in `alchemy.run.ts`, the `board` script, `.mcp.json`, `.claude/skills/board`, the README's board section; verify its typecheck, tests and `shoemaker sync --check`, with no deploy.
- [ ] 6.3 **[Ethan]** Deploy bim-as-code; confirm Alchemy updates rather than replaces `BoardWorker`, and existing threads and a pending follow-up are still there.

## Workflow follow-up

- Archive the change once 6.3 is confirmed.
