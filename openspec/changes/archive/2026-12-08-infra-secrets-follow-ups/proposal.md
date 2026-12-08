# Proposal

## Why

Two private repos upgrading to shoemaker 0.2.15 hit eight problems (four each, called A1–A4 and B1–B4 below).

**Repo A:**
- **A1.** Sync crashed mid-upgrade.
- **A2.** Sync left two Effect packages behind in the catalog.
- **A3.** `alchemy-shell` couldn't feed direnv.
- **A4.** Doctor rejected the root's dependencies on internal packages and gave no way forward.

**Repo B:**
- **B1.** It keeps Alchemy state in Postgres, which `infra.state` can't express.
- **B2.** It deploys to DigitalOcean, which isn't a shoemaker deploy target.
- **B3.** It was about to give up `secrets: 'infisical'`, the generated Infisical module and `bun run shell`.
- **B4.** State stores hold stack-created secrets unencrypted.

Working through them reopened the secrets questions the `alchemy-only-secrets` change left as follow-ups:
- **Partial loads.** How a one-off command gets just a few values.
- **Two stages.** How it gets values from two stages at once.
- **The shell.** How values reach a nix/direnv shell.
- **Typing.** How a secret's name stays type-checked between the stack that writes it and the code that reads it, without an import cycle between infra and apps.

This change records the answers, ships the fixes, and moves stack files from `stacks/` to `infra/`.

## What Changes

**Upgrade fixes** (A1 and A2, plus a sync gap found on the way):
- The published `shoemaker` CLI bundles `effect` and `@effect/*`. A host's root `overrides` can then no longer put the CLI on the Effect release the repo is leaving, in the middle of the sync that moves it. (A1, done in the working tree, to be proven against a host pinned to the old release.)
- The root catalog and `overrides` hold every Effect-family package the repo installs to `effect`'s release, whether a generator emits it or the repo added it. Alchemy packages already worked this way. (A2, done in the working tree.)
- A file whose sync strategy changes from owned to managed upgrades cleanly when the repo hasn't edited it. Today it reports a missing region and duplicates its content.

**`alchemy-shell` runner** (A3):
- `--only NAME,...` passes the shell's environment plus just the named values. It sets no `ALCHEMY_STAGE`, and fails before spawning when a name wasn't loaded. (Done in the working tree.)
- `--timeout <duration>` stops a load that hangs, so a direnv hook can't hang a shell.

**Dev shell (direnv):**
- `.envrc` becomes a managed file. Sync owns the region that holds `use flake`, and a repo may add its own guarded `alchemy-shell --only` line outside it.
- The README documents that line and its warnings: values in the shell are unmasked, visible to agents, and override Alchemy's providers for every command in that shell, deploys included.
- Nothing about it goes in `shoemaker.config.ts`.

**State:**
- `infra.state: 'postgres'` uses Alchemy's own `postgresState` from `@alchemy.run/sql`, reading its URL from the stack's `secrets` (B1, B3).
- `postgres` counts as a remote store, so `secrets: 'infisical'` and `infra.ci` accept it.
- The generated comment and the changeset state that state stores keep `Infisical.Secret` values unencrypted unless the stack adds a state-encryption layer (B4).

**Doctor** (A4):
- The `monorepo-layout` fix text for a root dependency on an internal package says where cross-package tests go instead: a workspace package such as `packages/integration`.
- The rule itself stays.

**Secrets guidance:**
- The generated AGENTS.md states how a secret is named, from who writes it and who reads it:
  - a value a person holds is read once, in the layer that uses it;
  - a value the stack makes for a runtime Alchemy binds is bound through the resource's `env`, never published;
  - a value the stack publishes for our own code outside the stack has its name owned by the reader and imported by the stack;
  - a value read by someone else's code keeps that reader's name.
- This replaces the rule that every created value is written with `Infisical.Secret`.

**BREAKING — `stacks/` → `infra/`:**
- Every stack file sync generates (`infisical.ts`, `infisical-guard.ts`, `github.ts`) moves to `infra/`, and every generator, check, script and doc that names the folder follows.
- Sync moves the owned files. The changeset carries numbered agent steps for the seed files it can't move (`infra/github.ts` and the import in `alchemy.run.ts`).
- Doctor fails while a `stacks/` folder remains.
- This repo's own `stacks/` moves too.

**Superseded by `stack-secrets`:** this change once held two shapes for a question to Alchemy upstream. No question is filed. `stack-secrets` builds typed in-process stage reads for Effect scripts (`StackSecrets.layer`, `loader` and `at`), and `--only ALIAS=stage:NAME` is dropped: a command that needs two stages becomes an Effect script.

## Capabilities

### New Capabilities
- `sync-upgrades`: sync runs and upgrades correctly inside a host that is mid-upgrade. This covers the CLI's own Effect, Effect-family catalog pins, and files whose sync strategy changes between versions.
- `dev-shell`: the generated nix/direnv entry point (`.envrc`), what sync owns in it, and how a repo loads selected secrets into it.
- `monorepo-layout`: doctor's rule for what the root package may depend on, and the fix it gives.

### Modified Capabilities
- `secrets-shell`: adds `--only` and `--timeout`; the stage variable is not set under `--only`.
- `alchemy-secrets`:
  - Postgres joins the remote state stores the secrets backend accepts.
  - "Stacks write the secrets they create" becomes the four-way rule for naming and passing secrets.
  - Stack paths move to `infra/`.
- `alchemy-deploy`: adds Postgres state and the `infra/` folder with its doctor check; credentials-stack requirements name `infra/github.ts`.
- `typescript-coverage`: stack-file requirements and scenarios name `infra/`.
- `repo-infrastructure`: this repo's own stacks move to `infra/`.

## Impact

- **`packages/cli`:**
  - `tsdown.config.ts`, `versions.ts`, `engine/generate.ts`, `engine/sync.ts` and `engine/plan.ts` (the owned-to-managed upgrade);
  - `config/schema.ts` (`StateStore`, remote-store checks);
  - `generators/infra/{alchemy,infisical,infisical-guard,github-stack,deploy-workflow}.ts`;
  - `generators/root/{nix,agents,readme,tooling}.ts`;
  - `doctor/{tooling,alchemy-secrets,secrets-backend}.ts`, `adopt/infer.ts` and `commands/init.ts`;
  - the generator, doctor and e2e tests.
- **`packages/alchemy`:**
  - the `shell/src/{cli,load,index}.ts` runner;
  - tests and README.
- **Dependencies:**
  - Postgres state adds `@alchemy.run/sql` (the Alchemy release) and `@effect/sql-pg` (the Effect release) to generated repos that choose it.
  - The CLI bin grows from about 0.5 MB to 1.8 MB.
- **This repo:** `stacks/` → `infra/`, its knip and tsconfig coverage, the root README, `packages/alchemy/README.md`, `packages/board/README.md`.
- **Existing repos:**
  - sync handles the managed `.envrc`, the moved owned stack files, the catalog pins and Postgres state;
  - the changeset's agent steps handle `infra/github.ts` and the import in `alchemy.run.ts`.
- **Upstream:** nothing. Multi-stage reads moved to `stack-secrets`.
