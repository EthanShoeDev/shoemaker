# Tasks

## 1. Spike (scratch only, no infra commands)

- [x] 1.1 Prove a `Secret` can be a `Config` with metadata on the pinned Effect: build one with `Config.schema`, attach a symbol property, yield it under `ConfigProvider.fromEnv`, and read the metadata back; record the result in design.md Decision 1 (if it fails, switch to the `.config` field and update the specs before going on)
- [x] 1.2 Prove a schema failure can be classified (missing, empty, invalid plus the expected form) without the message: feed an invalid URL holding a marker string and verify the marker appears in no formatted output
- [x] 1.3 Prove `InfisicalStore`'s login path: it resolves credentials exactly as `Infisical.Secrets` does (`resolveProviderConfig` + `InfisicalAuth` + `CredentialsConfig`, all public), under the `Alchemist.Services` `runCli` already provides; record it in design.md Decision 6. No live call was made: a read against a real project is left for the first migration (no throwaway project exists, and this machine's credentials are real)
- [x] 1.4 Prove that the runner can read a named export from the entrypoint beside `Alchemist.importStack` without building the stack twice; verify with a fixture whose module body counts evaluations
- [x] 1.5 Find, from upstream's `AuthProvider.ts` and Alchemy's CI handling, which Infisical login a non-GitHub CI runner uses (`INFISICAL_TOKEN`, OIDC, profile skipped under `CI`), and confirm from the state store code that state is kept per stack name and stage; write both answers into design.md Decision 9

## 2. `shoemaker-alchemy/secrets`

- [x] 2.1 Add the `secrets/` entry (exports, tsdown, `publishConfig`) with `Secret.redacted`, `Secret.string` and the options from Decision 1; verify a test yields each kind and an import-graph test shows the entry imports only `effect`
- [x] 2.2 Enforce non-empty by default, `optional`, and one schema for reading, checking and setting; verify tests for an empty value (fails like a missing one), an optional unset value (`Option.none`), and a URL schema
- [x] 2.3 Add `Secret.all(modules, { store })`, which keeps exported `Secret` values and fails on a duplicated name naming both; verify tests
- [x] 2.4 Document the API in `packages/alchemy/README.md` (define, read, where definitions live, don't pipe a `Secret` through `Config` combinators); verify by reading

## 3. `check` and the pre-check

- [x] 3.1 Load `secretDefinitions` beside the stack in `loadStackSecrets` (the 1.4 approach); verify a test where an entrypoint without the export behaves as before
- [x] 3.2 Implement the evaluator: applicable definitions for a stage, classified as present, missing, empty, invalid or unset (optional), against a given environment, with no value or schema message in any output; verify unit tests, including the marker test from 1.2
- [x] 3.3 Add `alchemy-shell check` over `loaded` (the shell doesn't count unless the list places it), with the report, undefined names at info, `filledBy: 'stack'` noted, and exit codes; verify `shell.test.ts` cases for missing, prod-only at a dev stage, optional, shell override and undefined names
- [x] 3.4 Run the pre-check before spawning over the merged environment, narrow it to `--only` names, and add `--no-check`; verify tests that the command never starts on failure, `--only` ignores unrelated missing values, and `--no-check` starts
- [x] 3.5 Document `check`, the pre-check, `--only` and `--no-check` in `packages/alchemy/README.md`; verify by reading

## 4. `set` and `InfisicalStore`

- [x] 4.1 Define the store interface (`target`, `exists`, `write`) and a fake store for tests; verify it compiles in `shell/`
- [x] 4.2 Add `alchemy-shell set NAME`: stdin to end, a non-echoing prompt on a terminal, immediate failure on empty input, one trailing newline trimmed unless `--raw`, and the refusals (undefined, `filledBy: 'stack'`, stage excluded, schema, existing value without `--replace`); verify `shell.test.ts` against the fake store for each, asserting no value in the output
- [x] 4.3 Implement `InfisicalStore` in `infisical/` with the login layers from 1.3, the guard first, `getSecretByNameV4` / `createSecretV4` / `updateSecretV4` (shared type, comment = description), and an approval response failing by name; verify unit tests with a stubbed distilled client
- [x] 4.4 Document `set` (pipe a file, never `echo` a value, write access needed, `--replace`, `--raw`) in `packages/alchemy/README.md` and write `.changeset/secret-definitions-alchemy.md` (patch); verify by reading

## 5. Config and generators

- [x] 5.1 Allow `state: 'local'` with `secrets: 'infisical'` when `deploy: 'none'` and `infra.ci` is unset, and correct the `secretsProblem` comment and messages; verify `config.test.ts` for the allowed case and for a deploying repo still refused
- [x] 5.2 Have `init` offer `local` first for `deploy: 'none'`, and check that `adopt` infers it; verify the init and infer tests
- [x] 5.3 In `generators/infra/infisical.ts`, export `infisicalTarget(stage)` used by `stageSecrets`, an `infisicalStore` built on it, and a `StateDatabaseUrl` definition under Postgres state; verify the generator tests and that a generated sample typechecks
- [x] 5.4 Generate the root `secrets.ts` seed (a commented example, the rule on where definitions live) and the `secretDefinitions` export in `alchemy.run.ts`, plus the local-state comment from the spec; verify generator tests for local, cloudflare and postgres state
- [x] 5.5 Add the root `secrets:check` and `secrets:set` scripts (with `--profile` when set); verify the root generator test
- [x] 5.6 Rewrite the AGENTS.md secrets region around `Secret`, `filledBy`, `secrets:check` and `secrets:set` (pipe a file, never echo); verify the agents generator test
- [x] 5.7 Add a `secrets-only` preset (`deploy: 'none'`, `state: 'local'`, `secrets: 'infisical'`, no CI) to `test/presets.ts`; verify e2e generates, installs, passes its checks and `sync --check` shows no drift (no infra commands, and no `secrets:check` against a real backend)

## 6. Docs for adopting repos

- [x] 6.1 Write the README "Secrets and state" section (Decision 9: the setup table, local state across machines, sharing a remote store, defining/checking/setting, non-GitHub CI from 1.5, adopting an existing Infisical project), and shorten the `secrets` bullet to point to it; verify by reading that no private repo is named and every command shown exists
- [x] 6.2 Write `.changeset/secret-definitions.md` (shoemaker, patch) with the numbered migration steps from design.md; verify each step's command and snippet against a generated sample

## 7. Integration

- [x] 7.1 Run `bunx turbo run lint:check --filter=shoemaker --filter=shoemaker-alchemy` and `bunx turbo run test`; verify both pass with zero warnings and every e2e preset reports no drift

## Workflow follow-up

- Archive `infra-secrets-follow-ups` before archiving this change: this change's `alchemy-secrets` delta modifies requirements that change adds.
- After release, migrate one secrets-only repo and one deploying repo with the changeset steps, and decide from what they turn up whether doctor should flag inline `Config` reads.
