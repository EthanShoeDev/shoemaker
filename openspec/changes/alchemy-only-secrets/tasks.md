# Tasks

## 1. Spike: load a stack's secrets outside the CLI

- [x] 1.1 In a scratch test under `packages/alchemy/test/`, import a fixture stack whose `secrets` list has a fake provider (a `ConfigProvider` layer over a fixed record), a pass-through guard, and a failing entry. Build each entry's layer as design decision 2 says, with `Alchemist.layer()` plus `Stage`, `Stack` and `AuthProviders` (decision 3), and walk it into a record. Verify:
  - the record holds the fake values;
  - the guard runs and adds nothing;
  - the failing entry's message comes back;
  - no state store or `providers` layer is built (assert that none was required).
- [x] 1.2 Confirm from Alchemy's source how `@alchemy.run/infisical` resolves credentials (`resolveCredentials`) and what it needs from `AuthProviders`. Record in `shell/UPSTREAM.md` which internal modules the runner imports and why. Verify that the spike test builds the real `Infisical.Secrets(...).layer` in discovery mode without a network call.

## 2. `alchemy-shell` in shoemaker-alchemy

- [x] 2.1 Add `packages/alchemy/shell/src/` with the loader from the spike: resolve the entrypoint, evaluate `secrets` for the stage, load each entry, place `ProcessEnv` where listed (last when not), and merge. Verify with unit tests for each `secrets-shell` scenario on precedence: a shell override wins, a listed `ProcessEnv` placed first loses, a stray `.env` is ignored, and a non-prod stage gets the callback's `dev` value.
- [x] 2.2 Add the `effect/cli` command with Alchemy's `--stage`, `--profile`, `--config`/`-c` and `--log-level`, copied from `alchemy/src/Cli/commands/flags.ts`, then `-- <command...>`. Verify with tests:
  - defaults (`$ALCHEMY_STAGE`, `dev_$USER`, `./alchemy.run.ts`);
  - a missing entrypoint fails naming `--config`;
  - an invalid stage name is rejected.
- [x] 2.3 Start the command with `ChildProcessSpawner`: inherited stdio, the merged env plus `ALCHEMY_STAGE`, SIGINT/SIGTERM forwarded, and the child's exit code (or 128 + signal) returned. Verify with tests that spawn `bun -e`: exit code 3 passes through, a SIGINT reaches the child, the child sees `ALCHEMY_STAGE`, and a failing source exits non-zero without spawning.
- [x] 2.4 Mask piped output (design decision 9): when stdout or stderr is not a TTY, pipe it through a masker that replaces loaded values of 8+ characters with `<redacted>` and keeps a carry-over tail between chunks. Verify with tests: a value printed whole, a value split across two writes, a short value left alone, a shell value left alone.
- [x] 2.5 Log loaded names at debug and `Loaded <n> values for stage <s>` at info, never values. Verify with a test that captures the logs at debug and finds no fixture value in them.
- [x] 2.6 Wire the package:
  - `"bin": { "alchemy-shell": ... }`, the `./shell` export, and the publish-manifest swap to `dist`;
  - a `tsdown` entry;
  - `shell/UPSTREAM.md` (shoemaker's own, no upstream issue, what replaces it);
  - a README table row and a usage section.

  Verify that `bun pm pack` in `packages/alchemy` contains the bin and `dist/shell.mjs`, and that `bunx turbo run lint:check --filter=shoemaker-alchemy` and its tests pass.
- [x] 2.7 Add a `patch` changeset for shoemaker-alchemy describing `alchemy-shell`. Verify that `bunx changeset status` lists it.

## 3. Config: `secrets: 'infisical' | 'none'`

- [x] 3.1 Change `SecretsManager` to `['infisical', 'none']`, and add the config problem that rejects `'infisical'` without `infra.kind: 'alchemy'` or with `state: 'local'`. Set `defaultConfig` to `secrets: 'none'`. Verify with `test/engine/config.test.ts` cases for each scenario in "The config names the secrets backend".
- [x] 3.2 In `src/config/load.ts`, fail on a raw `'varlock'` or `'secretspec'` with a tagged `RetiredSecretsManager` that names the field, `'infisical' | 'none'` and the changeset's steps, before decoding. Verify with a test that `sync` on such a config writes nothing and prints that message.
- [x] 3.3 Update the wizard (`commands/init.ts`): ask about secrets only after alchemy with remote state is chosen, offer `infisical`/`none`, default to `infisical`, and ask for `infra.infisicalProject` when `infisical`. Verify with the init tests and a `bun run wizard:local` run through both paths.
- [x] 3.4 Update `adopt/infer.ts` to infer `infisical` from `Infisical.Secrets` in `alchemy.run.ts` or `stacks/infisical.ts`, and `none` otherwise. Verify with `test/adopt/infer.test.ts` cases for both.
- [x] 3.5 Make `readsInfisical` read `secrets === 'infisical'`, and replace every `!== 'none'` / `=== 'varlock'` secrets test in generators and doctor with it. Verify that `grep -rn "'varlock'\|'secretspec'" packages/cli/src` finds only the retired-value check in `load.ts`.

## 4. Generators switch to the runner

- [x] 4.1 Rewrite `withSecrets` in `generators/shared.ts` to emit `alchemy-shell [--profile p] [--stage s] [-c <root>/alchemy.run.ts] -- <command>` (design decision 6). Verify with unit tests for profile, stage and config-path combinations, and with `secrets: 'none'`.
- [x] 4.2 Add the root `shell` script and the shoemaker-alchemy root devDependency when `secrets` is `infisical`. Verify with root package.json snapshots for `infisical` (with and without `infra.profile`) and `none`.
- [x] 4.3 Change the app scripts:
  - `effect-api` `dev` goes under the runner with `-c ../../alchemy.run.ts`, without `varlock.loadPath`;
  - non-Cloudflare `tanstack-start` `dev` goes under the runner, without `varlockVitePlugin` or its packages;
  - `apk:<app>` becomes `nix develop .#android --command alchemy-shell --stage prod -- ...`, and the expo-release text names Infisical `prod`.

  Verify with the app generator snapshots in `test/generators/apps/`.
- [x] 4.4 Delete `generators/secrets/varlock.ts`, `secretspec.ts`, `secretsTooling` and `appEnvVar`. Trim `EnvVar` to the fields turbo and nx still read. Remove `APP_ENV` from turbo `globalEnv` and nx inputs. Add `HOME`, `USER`, `ALCHEMY_*` and `INFISICAL_*` to turbo's `globalPassThroughEnv`. Verify with `test/generators/secrets/` (rewritten or removed) and turbo/nx snapshots. Also verify by hand in an e2e sample that `bun run dev` reaches the runner with `INFISICAL_DOMAIN` set, and that it fails at the guard rather than at a missing variable when the profile is absent.
- [x] 4.5 Remove the varlock entries from `versions.ts` and the `secretspec` nix package contribution. Verify with `test/versions.test.ts` and the nix snapshot.
- [x] 4.6 Rewrite the AGENTS.md secrets region (`root/agents.ts`) and the generated README line (`root/readme.ts`) per "Stacks write the secrets they create". Verify with snapshots checking that the region names `Config`, `bun run shell --stage <stage> -- <command>`, `Infisical.Secret` and the Infisical UI.

## 5. Doctor

- [x] 5.1 Rewrite `doctor/secrets-backend.ts` around three checks:
  - leftover `.env.schema` / `secretspec.toml` / `varlock` / `@varlock/*`;
  - any dotenv assignment (except `.env.example`), with the fix naming `secrets: 'infisical'` in a `none` repo;
  - a stack listing `Secrets.DotEnv`.

  Verify with fixture tests for each scenario in "Values live only in the backend" and "Doctor rejects a retired secrets manager's files".
- [x] 5.2 Remove the "secrets manager when the repo reads env" and raw-`process.env` checks from `doctor/security.ts`, and key `doctor/alchemy-secrets.ts` off `secrets === 'infisical'`. Verify with `test/doctor/` updates and `bun run test`.

## 6. shoemaker-oxlint-config

- [x] 6.1 Remove the `varlock` option, the `env-access/no-raw-env-access` rule and its local plugin (if nothing else uses it). Set `effecttsgo/process-env-in-effect` to `error`, with a one-line reason. Update `root/tooling.ts` so it stops passing the option. Verify with `packages/oxlint-config/test/oxlint-accepts.test.ts`: a fixture reading `process.env` inside `Effect.gen` fails, and one at module level in a Vite config passes.
- [x] 6.2 Add a `patch` changeset for shoemaker-oxlint-config saying the option is gone and Effect code must read `Config`. Verify that `bunx changeset status` lists it.

## 7. Docs, migration and e2e

- [x] 7.1 Update README (Secrets, Infra, remote-secrets-only) and AGENTS.md (the reference repo note on varlock/secretspec) to describe `secrets: 'infisical'`, the stack's `secrets` list and `bun run shell`. Verify that `grep -rn -i "varlock\|secretspec" README.md AGENTS.md packages/*/README.md` finds only reference-repo mentions.
- [x] 7.2 Write the CLI's `patch` changeset with the design's numbered migration steps. Verify by following the steps in an e2e sample generated by the previous published shoemaker (varlock preset): sync succeeds, doctor passes, and `bun run shell -- bun -e 'console.log(Object.keys(process.env).length)'` fails only at the Infisical guard (no real Infisical is contacted).
- [x] 7.3 Move the e2e presets from `varlock`/`secretspec` to `infisical`, and make sure e2e packs shoemaker-alchemy for the samples. Verify that `bun run test` passes with every preset: generated scripts typecheck and lint, `sync --check` reports no drift, and no sample runs `infra:*` or contacts Infisical.
- [x] 7.4 Run `bunx turbo run lint:check` and `bunx turbo run test` across the repo. Verify both pass with zero warnings.

## Workflow follow-up

- Archive `fix-host-adoption-gaps` and `fix-ci-token-and-app-kind-changes` before archiving this change. Its deltas are written against the specs those two produce.
- After archive, check that `openspec/specs/alchemy-secrets/spec.md` has no varlock or secretspec scenario left.
