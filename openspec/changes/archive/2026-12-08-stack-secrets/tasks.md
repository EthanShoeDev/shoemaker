# Tasks

## 1. Shared loading setup

- [x] 1.1 Move stage validation (`STAGE_NAME_PATTERN`), the module-keeping entrypoint import, `pinnedBaseProvider`, `secretsServices` and resolving the `secrets` option from `shell/src/load.ts` into `stack-secrets/src/Load.ts`. Have the import return the stack, `secretDefinitions` and `alchemyProfile` from one evaluation, and make the runner import the moved code. Verify `bun run test` passes `shell.test.ts` and `definitions.test.ts` unchanged, and that the evaluation-count fixture still counts one.
- [x] 1.2 Add the `./stack-secrets` subpath: `package.json` `exports`, `publishConfig.exports`, `files`, and a `stack-secrets` tsdown entry. Verify `bunx turbo run build --filter=shoemaker-alchemy` emits `dist/stack-secrets.mjs` and `.d.mts`.

## 2. Stage provider and the layer

- [x] 2.1 Build a stage's `ConfigProvider` by folding the resolved entries' layers in order (`Layer.fresh`, assembled configuration below, `ALCHEMY_PROFILE` pinned), dropping `ProcessEnv` entries and adding no trailing shell. Test with `test/fixtures` stacks and the fake Infisical:
  - a later entry wins;
  - an entry sees earlier values;
  - a shell-only name reads as missing;
  - a shell value never replaces a loaded one;
  - a provider's login still reads `INFISICAL_TOKEN` from the environment;
  - no state layer is built.
- [x] 2.2 Implement `StackSecrets.layer({ stage, require?, profile?, entrypoint? })` providing `Alchemist.layer()` internally and exposing only `ConfigProvider`. Test that:
  - a yielded `Secret` and a plain `Config.Redacted` read the stage's value;
  - `process.env` is unchanged afterward;
  - an invalid stage fails before the entrypoint is imported;
  - a missing entrypoint fails naming the resolved path;
  - an `entrypoint` option works from another working directory;
  - a provider failure is a tagged error naming the stage and holding no value.
- [x] 2.3 Implement profile resolution (option, then entrypoint `alchemyProfile`, then `$ALCHEMY_PROFILE`, then default). Verify with tests for each step of the order, using a fixture entrypoint that exports `alchemyProfile`.
- [x] 2.4 Implement `require`: read each definition's raw value from the stage provider and classify it with `SecretCheck.checkOne`. Fail once with a user-facing `MissingSecretsError` listing every failing name, status, description and redacted reason, ignoring `stages` and passing absent `optional` definitions. Verify with tests: two missing values are reported together; a marker value in an invalid input never appears in the error's message or its pretty-printed cause.

## 3. Several stages

- [x] 3.1 Implement `StackSecrets.loader({ profile?, entrypoint? })`, a scoped layer memoizing the entrypoint and each stage, where a failed load is not memoized. Implement `StackSecrets.at(stage, { require? })` providing that stage's `ConfigProvider` to an effect. Re-express `layer` as the loader plus one lookup. Test that:
  - two stages read their own values in one program;
  - five reads of one stage load it once (counting fixture);
  - concurrent first reads share one load;
  - the entrypoint is evaluated once across stages.
- [x] 3.2 Write `stack-secrets/UPSTREAM.md` (what upstream API would replace the module; no upstream issue is filed) and document `layer`, `loader`, `at` and `require` in `packages/alchemy/README.md`, including the shell-ignoring rule, the profile order and the lack of output masking. Verify each README example typechecks by copying it into a test file.

## 4. Generated repos

- [x] 4.1 In `generators/infra/infisical.ts`, always export `alchemyProfile: string | undefined` from `infra.profile`. In `generators/infra/alchemy.ts`, add `export { alchemyProfile } from './infra/infisical.ts';` to the seed when `secrets: 'infisical'`. Verify with generator unit tests for a profiled and an unprofiled config, and that `sync --check` reports no drift for e2e presets.
- [x] 4.2 Rewrite the AGENTS.md secrets region (`generators/root/agents.ts`): Effect scripts provide `StackSecrets.layer({ stage, require })` and run directly; `bun run shell` is for commands outside Effect. Verify with the agents generator test and the sync-drift test.
- [x] 4.3 Add a script to one e2e preset with `secrets: 'infisical'` (e.g. `scripts/stage-check.ts`) that provides `StackSecrets.layer` and yields a root `secrets.ts` definition. Verify that e2e typechecks and lints it. Don't run it: it would need a live Infisical login.

## 5. Docs, specs history and release

- [x] 5.1 Update the root README "Secrets and state" section with the model (one provider per stage; Effect code reads it in-process; `alchemy-shell` flattens it for everything else) and a pointer to the package README. Verify the README's examples match the exported names.
- [x] 5.2 Mark `infra-secrets-follow-ups` Decision 10, its proposal's held items and its "ask Alchemy upstream" follow-up as superseded (no question is filed) by `stack-secrets`, with `--only ALIAS=stage:NAME` dropped. Verify `bun run openspec validate infra-secrets-follow-ups` still passes.
- [x] 5.3 Add patch changesets for `shoemaker-alchemy` (the new subpath) and `shoemaker` (the profile export, the AGENTS.md region, and the design's numbered migration steps for the `alchemy.run.ts` re-export and moving Effect scripts off the runner). Verify `bunx changeset status` lists both as patch.
- [x] 5.4 Run `bunx turbo run lint:check --filter=shoemaker-alchemy`, `bunx turbo run lint:check --filter=shoemaker` and `bunx turbo run test` (including e2e), and confirm all pass with zero warnings.

## Workflow follow-up

- Archive `infra-secrets-follow-ups` and `secret-definitions` before archiving this change.
- Prove the layer in the game client repo: move its release and macOS signing scripts off `bun run shell`, then run its Windows nightly.
