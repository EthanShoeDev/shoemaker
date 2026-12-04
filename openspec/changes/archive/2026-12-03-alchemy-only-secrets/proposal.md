# Proposal

## Why

A generated repo already has its alchemy stacks load secrets from Infisical themselves (`Infisical.Secrets` in `stacks/infisical.ts`), and its stacks write the secrets they mint back with `Infisical.Secret`. Yet it still carries a second secrets system, varlock or secretspec, with its own schema file, plugin setup, login and runner. Their only remaining job is starting local processes (`dev`, `apk:*`, one-off scripts) with values in their environment.

That one job is the gap: Alchemy has no command that runs a process with a stack's secrets, the way `sst shell` does. So running a script against the prod database means varlock, secretspec or the Infisical CLI, each one tied to Infisical or to its own config. If the stack's `secrets` list could start a process too, one declaration would serve deploys, local dev and one-off commands. Switching backends (1Password, Doppler, ...) would then mean editing that list and nothing else.

## What Changes

- **Alchemy manages secrets end to end.** A stack's `secrets` list is the only place that says where values come from:
  - stacks read them at deploy time, and the deployed host gets them through Alchemy's bindings;
  - stacks write the values they create into Infisical with `Infisical.Secret`, as `stacks/github.ts` already does;
  - local processes get them through the new runner;
  - only values a person holds (a third-party API key) are entered in Infisical by hand.
- **New: `alchemy-shell` in shoemaker-alchemy.** `bun run shell --stage prod -- sh -c 'psql "$DATABASE_URL"'` loads the `secrets` declared by the repo's `alchemy.run.ts` for that stage, using the alchemy profile. It then runs the command with the values in its environment, passing on its signals and exit code. It never plans, deploys or touches state, and it never prints a value.
  - It is written as an upstream `alchemy shell` command would be. No upstream issue is filed: the README marks it as shoemaker's own.
  - It works with any backend, because it reads the stack's list rather than calling Infisical.
  - It takes Alchemy's own flags (`--stage`, `--profile`, `--config`) with Alchemy's defaults. One generator function emits it, so an upstream `alchemy shell` could replace it with a one-line change.
  - From varlock and secretspec it takes one thing: masking values in piped output, which matters because agents read that output.
- **BREAKING: varlock and secretspec are removed.**
  - `secrets` becomes `'infisical' | 'none'`. `'infisical'` requires `infra.kind: 'alchemy'` with a remote state store, so nothing about secrets lives on one machine. A repo that only needs secrets uses `deploy: 'none'`.
  - The values name a backend, so a later one (say `'1password'`) is another value next to `stacks/infisical.ts`.
  - `'varlock'` and `'secretspec'` no longer decode. The error names the field and the changeset's migration steps.
- **Scripts that start app processes run under the runner.** These were wrapped by `varlock run` or `secretspec run`, or loaded through varlock's Vite plugin:
  - each Bun `effect-api` app's `dev`;
  - `apk:<app>`, at stage `prod`;
  - a non-Cloudflare `tanstack-start` app's `dev`.
  - `infra:*` keep calling alchemy directly.
- **Gone from generated repos:**
  - `.env.schema` and `secretspec.toml`;
  - the `varlock` / `@varlock/*` packages and the `secretspec` nix package;
  - `APP_ENV` and its turbo/nx cache keys;
  - the `env-access/no-raw-env-access` rule and its `varlock` option in `shoemaker-oxlint-config`. `effecttsgo/process-env-in-effect` turns on instead, so Effect code reads `Config`;
  - turbo now passes `HOME`, `USER`, `ALCHEMY_*` and `INFISICAL_*` through, so the runner works inside tasks;
  - varlock's Vite plugin, and `package.json` `varlock.loadPath`.
  - Effect `Config` is how code reads and validates values.
- **Init, adopt, AGENTS.md, README:** the wizard offers `infisical` or `none`. Adopt infers `infisical` from an alchemy stack that declares `Infisical.Secrets`. The generated docs describe the runner instead of a secrets manager.
- **Doctor:**
  - `secrets-backend` and the security checks drop their varlock/secretspec rules.
  - They now fail on a leftover `.env.schema` or `secretspec.toml`, a stack that loads secrets from a dotenv file, or a secret value in a dotenv file.
- **Existing repos:** the changeset carries numbered agent steps to:
  - set `secrets: 'infisical'` (or `'none'`);
  - delete everything varlock and secretspec added;
  - run `shoemaker sync`, which swaps the scripts to the runner.

## Capabilities

### New Capabilities

- `secrets-shell`: running any local command with a stack's secrets for a chosen stage, through `alchemy-shell`. Covers how the runner finds and loads the stack, its precedence, safety and process handling, and the scripts sync points at it.

### Modified Capabilities

- `alchemy-secrets`:
  - `secrets` names the backend (`infisical`), not a manager, and old values fail with migration steps.
  - App-process scripts run under `alchemy-shell` instead of a secrets manager's runner.
  - Doctor rejects leftover varlock and secretspec files.
- `alchemy-deploy`: the scenarios that name varlock now name `secrets: 'infisical'`. No behavior change beyond the rename.

## Impact

- **shoemaker-alchemy** (`packages/alchemy`): a new `shell/` folder (source, tests, `NOTES.md`) and a `bin` entry. The README table gains a row marked "shoemaker's own".
- **Config**: `SecretsManager` in `packages/cli/src/config/schema.ts`, its validation, `defaultConfig`, and the decode error. Also `commands/init.ts` and `adopt/infer.ts`.
- **Generators**:
  - `generators/secrets/` loses the varlock and secretspec renderers;
  - `withSecrets` in `generators/shared.ts`;
  - `apps/effect-api.ts`, `apps/tanstack-start.ts`, `apps/expo-release.ts`;
  - `infra/infisical.ts` (`readsInfisical`) and `infra/alchemy.ts`, which add the root `shell` script and the shoemaker-alchemy dependency;
  - `root/agents.ts`, `root/readme.ts`, `root/tooling.ts`, `root/package-json.ts`;
  - `task-runner/turbo.ts` and `nx.ts` (`APP_ENV`).
- **shoemaker-oxlint-config**: the `varlock` option and the rule it enabled go away.
- **Versions**: varlock entries leave `packages/cli/src/versions.ts`.
- **Doctor**: `doctor/secrets-backend.ts`, `doctor/security.ts`, `doctor/alchemy-secrets.ts`.
- **Tests**: generator, doctor, config and adopt tests. The e2e presets move from `varlock`/`secretspec` to `infisical`. The runner is tested with a fake secrets provider. Nothing contacts Infisical or runs `infra:*`.
- **Docs**: README (Secrets, Infra) and AGENTS.md (the reference repo list keeps varlock and secretspec only as references, or drops them).
- **Ordering**: written against the specs after `fix-host-adoption-gaps` and `fix-ci-token-and-app-kind-changes` are archived. Both are complete; archive them first.
