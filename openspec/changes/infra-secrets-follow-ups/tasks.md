# Tasks

## 1. Upgrade fixes (in the working tree; finish and prove)

- [x] 1.1 Bundle `effect` and `@effect/*` into the CLI bin (`packages/cli/tsdown.config.ts`); verified: the built bin imports no Effect module and `--help` runs
- [x] 1.2 Hold repo-added Effect-family packages to `effect`'s release in catalog and overrides (`versions.ts` `isFamilyPackage`, `engine/generate.ts`, `engine/sync.ts`); verified by the root generator test for `@effect/sql-d1` and `@effect/platform-browser`
- [x] 1.3 Add a test for an Effect-family package listed only in the root catalog (no dependant); verify `bun run test` in `packages/cli`
- [x] 1.4 Prove A1 end to end: pack the CLI, make a scratch host whose root `overrides` pin `effect` to 4.1.7, install the packed shoemaker, and run `bun run shoemaker:sync` there; verify it completes and rewrites the pins (scratch dir only, no infra commands)
- [x] 1.5 Make the upgrade instructions say: bump shoemaker, `bun install`, then `bun run shoemaker:sync` (no `bunx`), matching AGENTS.md; verify by reading both

## 2. Sync engine: owned → managed upgrade

- [x] 2.1 In `engine/plan.ts`, when the baseline strategy is `owned` and disk matches its hash, write the managed render with no missing-region problem; verify with a plan test: one region, one copy of its body, no problem
- [x] 2.2 Keep an edited owned file a conflict that writes nothing, and `--force` writing the managed render; verify with plan tests for both

## 3. Runner flags

- [x] 3.1 `--only NAME,...` (shell env plus the named merged values, no `ALCHEMY_STAGE`, fail before spawning on an unloaded name); verified by `packages/alchemy/test/shell.test.ts`
- [x] 3.2 Add `--timeout <duration>` bounding only the load (an Effect timeout around `loadStackSecrets`, a tagged user-facing error naming the timeout, `--timeout` in `VALUE_FLAGS`); verify with tests for a hanging source (exits non-zero, never spawns) and a long command (keeps running)
- [x] 3.3 Test that masking under `--only` covers the named values; verify in `shell.test.ts`
- [x] 3.4 Make an `--only` list that names nothing (`""`, `" , "`) fail before spawning; verify with a test that the command never starts
- [x] 3.5 Update `packages/alchemy/README.md` (`--only`, `--timeout`, the direnv line and its three warnings) and `.changeset/alchemy-shell-only.md`; verify by reading

## 4. `stacks/` → `infra/`

- [x] 4.1 Change `INFISICAL_MODULE`, `INFISICAL_GUARD_MODULE` and `GITHUB_STACK` to `infra/`, and the `./stacks/infisical.ts` import `alchemy.run.ts` renders; verify generator tests updated and passing
- [x] 4.2 Update the knip entry (`generators/root/tooling.ts`), doctor reads and globs (`doctor/alchemy-secrets.ts`, `doctor/secrets-backend.ts`), `adopt/infer.ts`, and every comment, `init` prompt, README and AGENTS.md string that says `stacks/`; verify `grep -rn "stacks/" packages/cli/src` finds only the leftover-folder check
- [x] 4.3 Add a doctor finding that fails while a `stacks/` folder exists, with the migration steps as its fix; verify with a doctor test
- [x] 4.4 Move this repo's `stacks/` to `infra/` with `git mv`, and update `package.json` scripts, `tsconfig.json`, `knip.ts` and `turbo.jsonc` inputs; verify `bunx turbo run lint:check` and typecheck pass at the root (no infra commands)
- [x] 4.5 Update the root `README.md`, `packages/alchemy/README.md` and `packages/board/README.md` mentions; verify by grep

## 5. Dev shell

- [x] 5.1 Make `.envrc` managed in `generators/root/nix.ts`, with a `use flake` region; verify generator test and an e2e preset with no drift after sync
- [x] 5.2 Add the README's direnv section for `secrets: 'infisical'` (the guarded `direnv_load` line with `--stage`, `--only`, `--timeout`, `|| log_error`, `watch_file`, and the three warnings); verify generator snapshot
- [x] 5.3 Check by hand that the documented line works in a scratch direnv shell with a dummy stack (`Secrets.DotEnv`-free, a layer of dummy values): `PATH` intact, only the named values present, and a failing load still loads the flake; record the result in the PR. Result (direnv 2.38.2, a scratch dir with a dummy-value stack and an `export` line in the region standing in for `use flake`): the shell kept `PATH` and the region's variable, got `BOARD_URL` and `BOARD_TOKEN` but not the third loaded value or `ALCHEMY_STAGE`; with a never-answering source, `--timeout 3s` failed after 3s, `log_error` printed, and the region's variable still loaded

## 6. Postgres state

- [x] 6.1 Add `'postgres'` to `StateStore`, and accept it in the remote-store checks for `secrets: 'infisical'` and `infra.ci` (`config/schema.ts`), with messages listing it; verify config tests
- [x] 6.2 Render `postgresState({ url: Config.Redacted('STATE_DATABASE_URL') })` with its import, plus the unencrypted-state comment; add `@alchemy.run/sql` and `@effect/sql-pg` at their family versions (`versions.ts`), and no cloud state provider; verify generator tests
- [x] 6.3 Add a `postgres` + `deploy: 'none'` + `secrets: 'infisical'` preset to `packages/cli/test/presets.ts`; verify e2e typechecks it and `sync --check` is clean (no infra commands)
- [x] 6.4 Reject `infra.ci` + `state: 'postgres'` without `secrets: 'infisical'` (`infraCiProblem`); verify a config test
- [x] 6.5 Give `infra/github.ts` the Postgres state store (`github-stack.ts` maps state only through `PROVIDER` today) with a header comment and README line naming `STATE_DATABASE_URL` from the shell for `infra:github`; verify generator test and the e2e preset typecheck
- [x] 6.6 Check the infra templates' other `state` switches (CI workflow, doctor, adopt inference) handle `postgres`; verify by grep for `StateStore` uses and tests

## 7. Doctor

- [x] 7.1 Give `monorepo-layout`'s root-dependency failure a fix naming cross-package tests and `packages/integration`; verify with a doctor test on a root depending on two internal packages
- [x] 7.2 Extend the retired-manager check to `.envrc` running `varlock` or `secretspec`, `flake.nix` installing them, and `.infisical.json`; verify doctor tests for each, and that a plain `.envrc` passes

## 8. Secrets guidance in AGENTS.md

- [x] 8.1 Rewrite the generated AGENTS.md secrets region (`generators/root/agents.ts`) with the four kinds (read once where used; bind, don't publish, unless a runner process needs it; reader owns the name, stack imports it downward by relative path; someone else's reader keeps its name) plus `bun run shell` and no values in files; verify generator test and e2e
- [x] 8.2 Check `infra/github.ts`'s generated comments match kind 4 (a string name for CI's reader); verify by reading the generated preset

## 9. Release

- [x] 9.1 Merge `.changeset/sync-upgrade-fixes.md` and `.changeset/alchemy-shell-only.md` into one changeset per package so the notes don't repeat or contradict (drop the coreutils `timeout 5` from the runner's), then write the patch changeset with the migration steps from design.md (upgrade command, `.envrc`, `stacks/` → `infra/`, Postgres state and folder move, `.infisical.json`, `bun run shell --stage prod -- true` check, doctor), and the state-encryption note; verify by reading it against the design
- [x] 9.2 Run `bunx turbo run lint:check --filter=shoemaker --filter=shoemaker-alchemy` and `bunx turbo run test`; verify both pass
- [x] 9.3 Delete `docs/tmp.secrets-issues.md` once this change holds everything it records; verify `docs/` is gone

## Workflow follow-up

- Ask Alchemy upstream how one-off local scripts should get a stage's secrets, and two stages at once (design Decision 10). Build `StackSecrets.at` and `--only ALIAS=stage:NAME` as specified there only if they have no plan.
- A separate change for state encryption on Cloudflare, AWS and Postgres state.
