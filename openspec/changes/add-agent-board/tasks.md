# Tasks

Tasks marked **[bim-as-code]** happen in `~/bim-as-code`'s own checkout. Tasks marked **[Ethan]** include a publish or a deploy, which agents don't run. Package tasks also pass `bunx turbo run lint:check --filter=shoemaker-board` and `bun run test`.

## 1. Package and pins

- [x] 1.1 Add `@alchemy.run/domain` to the root catalog at the commit the other Alchemy packages are pinned to, and scaffold `packages/board` (manifest, subpaths, tsdown, turbo, vitest, `THIRD_PARTY_NOTICES`); verify `bun install` resolves one copy of every Alchemy package.
- [x] 1.2 Add `shoemaker-board` to the products' changesets `fixed` group and to knip's workspaces; verify `bunx changeset status` and `bunx knip` accept it.

## 2. Model and server

- [x] 2.1 Vendor bim-as-code's copy of the example (`packages/board-{domain,server,cli,web}`) into `domain/`, `server/`, `cli/` and `web/` as written, with only `@board/*` imports made relative, outside the repo's lint and formatting, and with its story tests (not its verify test, see design.md decision 6); verify they pass unchanged but for `Domain.verify`.
- [x] 2.2 Add the per-thread limits from design.md decision 5 and the `LimitReached` rejection in `Thread`; verify a test per limit, including that a stored thread exceeding a limit still loads and reads (spec: "Everything a caller can add to a thread is bounded").
- [x] 2.3 Export the server from `/server` with the example's `Session.ts` as the shared-token identity; verify the moved agent tests pass, plus a test where a host's own `Session` layer replaces the token and every MCP tool and CLI subcommand keeps its name.
- [x] 2.4 Verify, with tests over the harness, that a request without credentials, or with the name `${BOARD_ACTOR}`, is refused before any aggregate is reached, and that a token from another stage is refused.

## 3. CLI, web app and skill

- [x] 3.1 Move the CLI into `/cli` and `bin.board`; verify the moved tests, and that a refusal prints JSON on stderr with exit code 1.
- [x] 3.2 Move the Foldkit app into the package with Foldkit and Vite as devDependencies, built into `dist/web` by the package build; verify its tests and that `bun pm pack` contains `dist/web/index.html`.
- [x] 3.3 Move the skill to `skills/board/SKILL.md`, rewritten for a host repo (`bunx board` or the host's script, the limits, no preview warning beyond what applies); verify every command in it matches a CLI subcommand by a test that parses the skill.

## 4. Host resource

- [x] 4.1 Write `Board` in `/alchemy`: the example's `BoardWorker`, the app Worker over `dist/web` with the `BOARD` binding, and the token, under the logical ids `BoardWorker`, `BoardApp` and `BoardToken`; verify by typecheck and a test that pins those ids and the `Board` and `Thread` names.
- [x] 4.2 Prove a clean install: pack the package, install it into a scratch project with no Foldkit or Vite, and typecheck a stack that yields `Board`; verify as a test in `packages/cli`'s e2e run, from the tarball it packs. Nothing is deployed.
- [x] 4.3 Write the package README (what it is, the trial status and preview overrides, the shared token's meaning, the `Board` resource, MCP in the project's `.mcp.json`, the CLI, installing the skill project-locally, the limits, account spending limits), add the board to the root README's products table, and add a changeset; verify the README's snippets typecheck in the scratch project from 4.2.
- [x] 4.4 Split `BoardWorker` into a tag and `BoardWorkerLive` (`.make()`), as in bim-as-code's `bf19fee`, and export them and `BoardApp` from `/alchemy`, with `Board` composing them and providing `BoardWorkerLive` itself; verify the names test still pins every id, and a test where another Worker binds the tag without the board's Durable Objects and still starts.
- [x] 4.5 Add `/client` with `layer` and `layerBinding` for `BoardApi.Client` (design.md decision 8); verify that a client over a binding to the board served in process starts a thread as its actor and reads it back, and that refusals arrive as `LimitReached` and `Unauthorized`.
- [x] 4.6 Extend the clean-install proof with a stack built from the parts and a host Worker that uses `layerBinding`; update the package README (the parts, a host's own Worker, the vendored change) and add a patch changeset with steps for a host that bound the board; verify the snippets typecheck in the scratch project.
- [ ] 4.7 **[Ethan]** Point out the trap on Alchemy PR 3506 (binding the example's `BoardWorker` from another Worker runs the board there), and link that comment from the README's list of vendored changes.
- [x] 4.8 Make every type in the package's declarations nameable by a host (bim-as-code hit TS2883 exporting a `layerBinding` layer): each subpath exports the types its signatures use from shared chunks (`BoardWorker` from `/client`, `Session` from `/server`), and `/` exports `LIMITS`, `Limit` and `LimitReached`; verify in the clean-install proof with a check over the installed declarations and a host module, importing only `/client`, emitted alone.

## 5. Roadmap

- [x] 5.1 Add the board to the roadmap as its own product (identity over admin keys next), take Alchemy's example out of the issue-tracker entry and say how issues may link to board threads, and note the shared token as the board's interim default under Agents; verify `bun run openspec validate add-agent-board --strict` passes.

## 6. Adoption

- [x] 6.1 **[Ethan]** Publish `shoemaker-board` once by hand and trust `release.yml` for it.
- [x] 6.2 **[bim-as-code]** (its commit `2a5d2f6`) Replace `packages/board-*` with the package: `Board` in `alchemy.run.ts`, the `board` script, `.mcp.json`, `.claude/skills/board`, the README's board section, and its gap filing's binding and client (`apps/site/src/gaps/gaps-live.ts`) to `BoardClient.layerBinding`; verify its typecheck, tests and `shoemaker sync --check`, with no deploy.
- [ ] 6.3 **[Ethan]** Deploy bim-as-code; confirm Alchemy updates rather than replaces `BoardWorker`, and existing threads and a pending follow-up are still there.

## Workflow follow-up

- Archive the change once 6.3 is confirmed.
