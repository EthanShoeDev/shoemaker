# Proposal

## Why

Effect code can't read a stage's secrets by itself today. It has to run under `alchemy-shell`, which loads one stage into `process.env` before the process starts. Env vars are flat, global, untyped and hold one stage, and most of the friction in the last three secrets changes came from that:
- `--only`;
- a shell value overriding prod;
- aliasing two stages;
- a pre-check that blocks a command on values it doesn't read;
- masking.

Effect already has the right transport, a `ConfigProvider` chosen by a layer, and every `secrets` entry an Alchemy stack lists already builds one. `infra-secrets-follow-ups` held this shape (its Decision 10) for an answer from Alchemy upstream. That question won't be filed, and upstream has no stateless "stage → `ConfigProvider`" API and no proposal for one, so shoemaker builds it. A repo's release and signing scripts (Effect, run on a Windows nightly too) need it now.

## What Changes

- **One model.** Each stage has one `ConfigProvider`, built from the stack's `secrets` list.
  - Effect code uses it directly, choosing the stage with a layer.
  - `alchemy-shell` stays the adapter for code outside Effect (shell scripts, Vite, game-engine builds, MCP servers). It flattens the same stage into env vars, as it does today.
  - `Secret` definitions, the `secrets` list and `infisicalTarget` each stay in one place. Nothing is defined twice.
- **New `shoemaker-alchemy/stack-secrets` export** with three functions:
  - `StackSecrets.layer({ stage, require?, profile?, entrypoint? })` replaces the program's `ConfigProvider` with that stage's. `require` lists definitions to check at startup: every missing, empty or invalid one fails at once, with descriptions and no values.
  - `StackSecrets.loader({ profile?, entrypoint? })` provides a service that loads each stage once, for programs that read more than one stage.
  - `StackSecrets.at(stage, { require? })` runs an effect (one read or a whole block) against that stage, through the loader.
- **Stage reads ignore the shell.** A pinned stage never takes a value from `process.env`: `Secrets.ProcessEnv` entries are dropped and no trailing shell entry is added. The provider's own login (`INFISICAL_TOKEN`, OIDC variables) still comes from the shell, as Alchemy's `CredentialsConfig` already arranges.
- **The profile travels with the repo.**
  - The generated `infra/infisical.ts` exports `alchemyProfile` (from `infra.profile`, or `undefined`), and the `alchemy.run.ts` seed re-exports it.
  - The loader resolves the profile in this order: the `profile` option, then that export, then `$ALCHEMY_PROFILE`, then Alchemy's default.
  - A repo whose package scripts pass `--profile personal` gets the same login when a script runs directly.
- **`alchemy-shell` shares the loading setup.** Importing the entrypoint, validating the stage and the services a `secrets` entry builds against move to the new module, and the runner imports them. Its flattening, masking and `--only` are unchanged.
- **Docs and agents.**
  - The README and `packages/alchemy/README.md` document the model and the three functions.
  - The generated AGENTS.md secrets region says Effect scripts read secrets with `StackSecrets.layer`, not `bun run shell`.
- **Supersedes Decision 10 of `infra-secrets-follow-ups`.** `StackSecrets.at` is built here. `--only ALIAS=stage:NAME` is dropped: a command that needs two stages is written as an Effect script.
- **Migration steps in the changeset** (patch) for existing repos:
  - add the `alchemyProfile` re-export to `alchemy.run.ts`;
  - move Effect scripts off `bun run shell --stage <stage> --`.

## Capabilities

### New Capabilities
- `stack-secrets`: reading a chosen stage's secrets inside an Effect program, one stage or several, with startup checks and no `process.env`. It also covers what generated repos provide for it: the profile export and agent guidance.

### Modified Capabilities
None. `alchemy-shell`'s behavior is unchanged; it only shares code. The `alchemy-secrets` requirements this would touch (the entrypoint's exports, the AGENTS.md region) are still in the unarchived `secret-definitions` delta, so the new behavior is stated in `stack-secrets` instead.

## Impact

- **`packages/alchemy`:**
  - new `stack-secrets/` (source, `UPSTREAM.md`, tests);
  - `shell/src/load.ts` imports the shared loading setup;
  - `package.json` exports, publish exports, `files` and tsdown entries.
- **`packages/cli`:**
  - `generators/infra/infisical.ts` (the `alchemyProfile` export);
  - `generators/infra/alchemy.ts` (the re-export in the seed);
  - `generators/root/agents.ts` (secrets region);
  - `generators/root/readme.ts` if it mentions running scripts.
- **Docs:** root README "Secrets and state", `packages/alchemy/README.md`, and changesets for `shoemaker` and `shoemaker-alchemy` (patch).
- **Order:** builds on `secret-definitions` and `infra-secrets-follow-ups`. Both are complete and should be archived first.
- **Out of scope:**
  - moving long-running dev processes (a Bun app's `dev`) off the runner;
  - lazy per-key fetching or caching with a TTL (providers download a stage once);
  - output masking inside the script;
  - the runner reading `alchemyProfile` in place of `--profile`;
  - asking Alchemy upstream about one-off scripts: no issue is filed.
