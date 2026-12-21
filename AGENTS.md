# shoemaker

Shared tooling (`shoemaker-*` config packages) plus the `shoemaker` CLI that
scaffolds new repos and keeps existing ones on Ethan's current preferences.

Prose lives in three places, and no other docs folder:

- README.md: the reference for every option and command. Keep it current
  when behavior changes.
- `openspec/`: requirements (`openspec/specs`) and proposed changes.
- `wiki/`: what stays true for months but is no requirement: where the work
  stands, the repository map, lessons. A page links the spec it relies on
  instead of restating it.

The preferences live in code, so a preference change usually touches two
places: the shared package (or generator) that encodes it, and the doctor
check that detects drift from it.

Repos made by an older shoemaker only pick up what `sync` rewrites; it never
touches seed files. When a change can't reach them that way, its changeset
carries numbered steps a coding agent can follow in the existing repo,
instead of a codemod.

## Rules

- Bun only: never npm, npx, pnpm or yarn. `bunx` for binaries.
- Tests: `bun run test` (vitest + `@effect/vitest`). Never `bun test`.
- Verify before a PR, not after every edit:
  `bunx turbo run lint:check --filter=<pkg>` and `bunx turbo run test`.
  `lint` mutates; `lint:check` does not.
- Effect v4 everywhere, at the one exact version `versions.ts` and the root
  catalog pin. `effect/cli` for CLIs, `Effect.fn` for effectful functions,
  tagged errors, `Clock` instead of `Date.now`, `Effect.log` instead of
  `console`.
- Inferred return types. Comments only for a non-obvious *why*.
- Zero warnings: every oxlint rule is `error` or `off`, and every rule change
  carries a one-line reason above it. Every disable directive needs a
  `-- reason`.
- Generated output must be deterministic. Versions come from
  `packages/cli/src/versions.ts` only; never emit `latest`.
  `bun run update:generated-versions` moves them to npm's latest.
- Every Alchemy package releases at one npm version (`alchemy` in
  `versions.ts`), and the `@distilled.cloud/*` SDKs it pins at one of theirs
  (`distilled`). This repo's root catalog and what generated repos receive
  hold every one to those versions; `update-versions` moves both families
  and the root catalog together. Alchemy's betas move APIs between releases,
  and each one peers on one `effect` minor, so move Alchemy and Effect
  together and prove it with e2e (`bun run test`).
- Effect UI ships in `effect` (`effect/ui`, `effect/ui/html`,
  `effect/ui/kit`). `@effect/ui-native` and `@effect/ui-devtools` release
  with `effect`, at its version: they are in `effectFamily`.
- Changesets are `patch` unless Ethan asks for `minor` or `major`.
- Don't `git stash`, reset or commit without being asked.
- Never run `infra:plan`/`deploy`/`destroy` in a generated sample: alchemy
  creates its state bucket even on a plan, and this machine has real cloud
  credentials. Prove infra templates with typecheck and tests only.

## Agent skills

Kit Langton's skills (`.claude/skills`, `.agents/skills`), board's and wiki's
are vendored by `bun run update:agent-skills`, which checks Kit's against his
site's hashes, and `sync` writes them into generated repos. This repo gets
Kit's and wiki's. Never edit the copies: put a difference here or in the
generator's AGENTS.md region.
`simplify` lives only in `.agents/skills`, so Claude Code keeps its own.

Where this repo differs from the `effect` skill, this repo wins:

- Error tags: an error's `_tag` is its deterministic key, `package/path/Name`
  (`'shoemaker-admin/core/errors/Forbidden'`), not `Module.Name`.
  `bun run lint` writes it.
- Services: named classes (`class CurrentAdmin extends Context.Service...`), no
  `export * as X` self-exports.
- Configuration: never `ConfigProvider.fromDotEnv` or a dotenv file.
- Lint: `shoemaker-oxlint-config`, not the pack `LINT.md` describes; entry
  points are known by file name, not an `edges` list.

## Wiki

- `wiki/` holds this repo's status, map and lessons. Read `wiki/llms.txt`
  first, then open only the pages the task needs.
- This repo runs the `wiki` bin from source, as it runs its own CLI: where
  the `wiki` skill says `bunx wiki <command>`, run `bun run wiki <command>`.
- Before calling a task done, update the pages the change makes wrong, then
  run `bun run wiki:catalog` and `bun run wiki:check` (`wiki check`, also in
  `lint:check`).
- When `wiki check` reports a page's sources changed, read
  `git diff <verified>..HEAD -- <sources>`, update the page, and only then
  run `bun run wiki verify <page>`.
- Record a caught mistake in `wiki/lessons.md`, ending with the rule it
  added. The `wiki` skill says how.

## OpenSpec

- Specs live in `openspec/specs`, proposed changes in `openspec/changes`. Use
  the `openspec-*` skills to propose, apply and archive a change. Without the
  dev shell, run the CLI as `bun run openspec`.
- Never run `openspec init` or `openspec update` here. Bump the pin in
  `versions.ts` and the root catalog, then `bun run update:openspec-skills`
  rewrites `skills.gen.ts` and this repo's skills.
- Agent tooling is project-local, here and in generated repos: skills,
  commands and MCP servers go in the repo, never in `~/.claude`, `~/.agents`,
  `~/.codex` or a user/global scope, where they load in every other project. A
  CLI may be global.

## Proving generator changes

`packages/cli/test/e2e.test.ts` (part of `bun run test`) packs the local
packages, generates each preset in `packages/cli/test/presets.ts` through
`shoemaker sync`, installs it, runs every check the sample defines and expects
`sync --check` to report no drift. The samples stay in `.e2e/<preset>`.
`bun run wizard:local` runs the interactive `init` against the same tarballs.

## Reference repos

`.external/` (gitignored) holds Ethan's repos (`repos-I-built/`) and upstream
references (`references/`: effect, varlock, secretspec, tsgo,
create-better-t-stack, Better-Fullstack, maple). Read them; never modify them.
