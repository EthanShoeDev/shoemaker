# Proposal

## Why

Dropping varlock and secretspec also dropped the part of them that mattered most: secrets defined in code, with a description and validation, plus a way to prove they all exist and to set one without a browser. `alchemy-only-secrets` said "an app's own `Config` reads are its declaration". That holds only when every reader is Effect code. A repo whose readers are builds, shell scripts and MCP servers (a game client, say) has no `Config` reads, so it has no list of its secrets and no check. A value a person sets can only be added through the Infisical UI. `Infisical.Secret` can't fill that gap: it requires `value` and writes the code's value back on every deploy.

Shoemaker also blocks such a repo outright, because `secrets: 'infisical'` requires a remote state store even when the stack makes nothing. The reason in the code is wrong: loading secrets never touches state.

And a repo adopting shoemaker can't tell from the README which state store fits its situation, or what local state costs once a second machine deploys.

## What Changes

- **A secret is defined once, as an Effect `Config`.** A new `shoemaker-alchemy/secrets` module, which depends only on `effect`, exports `Secret`. `Secret.redacted(name, options)` and `Secret.string(name, options)` return a `Config` with a description, an Effect Schema, the stages that need it, and who fills it (`filledBy: 'person' | 'stack'`, default `'person'`).
  - Effect code reads a value with `yield* Definition`.
  - Code outside Effect gets values through `alchemy-shell`.
  - Values are non-empty by default.
- **Definitions live with their reader.**
  - A package defines the values it reads.
  - A root `secrets.ts` defines values read outside any package: scripts, builds, MCP servers, CI.
  - The stack entrypoint collects them: `export const secretDefinitions = Secret.all([...modules], { store })`. This is the same downward import infra already uses.
- **`alchemy-shell check`** loads a stage and reports every definition that is missing, empty or invalid, with its description. It exits non-zero on any failure and never prints a value or a schema message that could contain one. It also notes, without failing, values the backend holds that no definition names.
- **`alchemy-shell set NAME`** writes a value a person holds.
  - **Input:** stdin, or a hidden prompt when stdin is a terminal. One trailing newline is trimmed unless `--raw` is passed.
  - **Checks before writing:**
    - the name must be defined, and the definition must not be `filledBy: 'stack'`;
    - the stage must be one the definition lists;
    - the value must pass the definition's schema;
    - overwriting an existing value needs `--replace`.
  - **Output:** it logs the project, environment and name it wrote, never the value, and sets the description as the backend's comment.
- **`alchemy-shell -- <command>` checks first.** Before starting the command, it checks the stage's definitions, failing on all of them at once.
  - `--only` checks just the names it passes.
  - `--no-check` skips the check.
  - A stack with no `secretDefinitions` behaves as before.
- **The Infisical writer.** `shoemaker-alchemy/infisical` exports `InfisicalStore`, which writes with the same profile login and guard that reading uses. The generated `infra/infisical.ts` exports `infisicalTarget(stage)`, so reads and writes resolve the same project and environment, and the store built on it.
- **Local state for repos that only use secrets.** `secrets: 'infisical'` accepts `state: 'local'` when `deploy: 'none'` and `infra.ci` is unset. The generated stack says local state holds nothing while the stack makes no resources, and that adding a resource means moving to a remote store.
- **Generated repos:**
  - a starter `secrets.ts` (seed), and `secretDefinitions` in `alchemy.run.ts`;
  - `STATE_DATABASE_URL` defined in `infra/infisical.ts` under Postgres state, so `check` covers it;
  - `secrets:check` and `secrets:set` scripts, with `--profile` when configured;
  - the AGENTS.md secrets region rewritten around `Secret`.
- **Docs for repos adopting shoemaker.** A new README section, "Secrets and state", covers:
  - choosing a setup for each kind of repo: deploys from CI, deploys from workstations, only uses secrets, or manages its own Infisical project;
  - what local state does once a second machine deploys;
  - sharing one remote store between repos;
  - defining, checking and setting secrets;
  - logging in from a non-GitHub CI runner;
  - adopting an existing Infisical project.
- **Migration steps in the changeset** for existing repos: move inline `Config` reads of hand-set values into definitions, add the export and the scripts, and add a CI `check` step.

## Capabilities

### New Capabilities
- `secret-definitions`: defining a repo's secrets in code, collecting the definitions in the stack entrypoint, and the `check` and `set` commands that use them.

### Modified Capabilities
- `secrets-shell`: the runner checks definitions before starting a command (`--only` narrows it, `--no-check` skips it). It also reads the entrypoint's `secretDefinitions` beside the stack, and generated repos get `secrets:check` and `secrets:set` scripts.
- `alchemy-secrets`: Infisical accepts local state for repos that only use secrets. Values a person holds and values the stack publishes for our code are defined with `Secret`, and the published one's name comes from the reader's definition. The AGENTS.md secrets region changes to match.

## Impact

- **`packages/alchemy`:**
  - new `secrets/` entry (`Secret`), which must stay runtime-safe for Workers: `effect` only;
  - `shell/` gains the `check` and `set` subcommands and the check before running;
  - `infisical/` gains `InfisicalStore`.
- **`packages/cli`:**
  - `config/schema.ts` (the `secretsProblem` rule and its comment);
  - `commands/init.ts` (local state offered for `deploy: 'none'`);
  - `generators/infra/infisical.ts` (`infisicalTarget`, the store, `STATE_DATABASE_URL`);
  - `generators/infra/alchemy.ts` (the `secretDefinitions` export, the local-state comment);
  - a new `secrets.ts` seed;
  - the root package scripts, `generators/root/agents.ts` and `generators/root/readme.ts`;
  - presets, and e2e for a secrets-only preset with local state.
- **Docs:** README (new section, plus the `secrets` bullet), `packages/alchemy/README.md`, and changesets for `shoemaker` and `shoemaker-alchemy` (patch).
- **Order:** this builds on `infra-secrets-follow-ups` (complete, not yet archived). Its delta specs are written against that change's result, so archive that change first.
- **Out of scope:**
  - a doctor check for inline `Config` reads outside definitions (wait until real repos show the false positives);
  - `unset` and `list` commands;
  - backends other than Infisical;
  - asking Alchemy upstream for writable secret providers.
