# Design

## Context

See proposal.md for the problems (A1–A4 and B1–B4). The facts below shape the approach.

### What the archived `alchemy-only-secrets` change settled

- **Alchemy manages secrets end to end.**
  - A stack's `secrets` list is the only place values come from.
  - Stacks write the values they create with `Infisical.Secret`.
  - Only values a person holds are entered by hand.
  - Local processes get values through `alchemy-shell`, written as an upstream `alchemy shell` would be.
- **Its Decision 9 rejected a generated per-app `Config` module:** "An app's own `Config` reads are its declaration."
- **It deferred** `--only`, a value scan, and an `--explain` report of each key's source.
- **It rejected:**
  - writing values to an env file;
  - the Infisical CLI;
  - stripping provider credentials from the child process.

### What Alchemy does (docs, source, examples at `2.0.0-beta.88`)

- **Config discovery.** A `Config` evaluated in a Worker's construction phase is discovered and bound at deploy, always as a secret. An async Worker declares an `env` record instead, typed with `Cloudflare.InferEnv`.
- **The `env` prop also takes `Output`s.** It classifies them at deploy time: `Redacted` → `secret_text`, `string` → `plain_text`, anything else → `json` (`@alchemy.run/cloudflare` `Workers/Worker.ts`).
- **`secrets` merging.**
  - Entries merge in list order, later winning.
  - The process environment is the implicit last entry.
  - Nothing is written to `process.env`: values live in an Effect `ConfigProvider`.
  - `ALCHEMY_PROFILE` comes only from `--profile` or the real environment.
- **Examples.** Every example reads `Config.Redacted('NAME')` by name where the value is used. None has a central declaration.
- **Structure.**
  - `alchemy.run.ts` is the composition root at the repo root.
  - Resources are inert exported values.
  - In the monorepo example each app declares its own Worker and the root imports it.
  - The multi-stack example shares a typed Stack handle through a workspace package.
  - A non-root stack file is deployed with `--config ./infra/app.ts`.
- **The CLI has no `shell` or `exec`.** Actions run inside a deploy, not ad hoc.
- **`Infisical.Secret`'s `name` is a plain string.** A value written during a deploy can't be read back with `Config` in the same deploy, because the stack loads `secrets` once at the start.
- **Postgres state is native.**
  - `postgresState({ url: Config.Redacted('STATE_DATABASE_URL') })` from `@alchemy.run/sql/PostgresState` takes a session advisory lock per stack and stage.
  - It needs `@effect/sql-pg`.
  - The state layer is built on top of the stack's `secrets`, so the URL can come from Infisical.
  - `alchemy/src/State` has a passphrase encryption layer.
- **Offline discovery can't list a stack's reads.** Alchemy intercepts `Config` during the plan phase after state is built, and stops at the first failing read. Nothing can list "every `Config` a stack reads" without state, so a static check against the IaC isn't available.

### How varlock did direnv (Repo A used it)

- **The recipe.** `watch_file .env .env.*` then `eval "$(varlock load --format shell)"`, with strict mode halting on a validation error.
- **Its own caution.** Varlock's docs recommend `varlock run` over shell loading, because loading into the shell bypasses masking.
- **No nix integration.** There was no nix page: nix was just `use flake` in the same `.envrc`.

### How `sst shell` did it, and its rough edges

- **What it did.** `sst shell` ran a command with every linked resource and secret of one stage.
- **Typed access.** Inside the app, `Resource.X` was typed because the infra linked `X` to the function, and SST generated a `.d.ts` from that link.
- **The rough edges** were what started this change:
  - always all of a stage's secrets, never a few;
  - only one stage per command, so copying prod's database into staging needed two shells.
- **Secrets weren't checked either.** `new sst.Secret('StripeKey')` named a string that `sst secret set` filled separately, and a missing value only failed when loaded.

### Constraints

- No code generation.
- No upward imports from packages to the root.
- `alchemy.run.ts` stays at the root.
- Follow Alchemy's shapes, so shoemaker's runner can be deleted if Alchemy builds one.

## Goals / Non-Goals

**Goals:**
- Name and pass secrets so that an import, not a convention, keeps a writer and its reader on one name, with the dependency direction Alchemy's layout already has.
- Let a shell or one-off command load a few values, deliberately, without hanging or loading the whole stage.
- Make the 0.2.15-style upgrade (an Effect minor, Alchemy beta, file strategy changes) work with `bun run shoemaker:sync`.

**Non-Goals:**
- **Checking hand-entered names against the backend at compile time.** Nothing can, in Alchemy or SST: only a load proves a value exists.
- **A DigitalOcean deploy target** (B2). `deploy: 'none'` plus the repo's own resources in its stack covers it.
- **Encrypting state** (B4). This change states the gap; adding encryption is its own change.
- **The repos' own code.** Breaks in their code that the upgrade exposed are theirs to fix.

## Decisions

### 1. Four kinds of secret, decided by writer and reader

A string name is only a problem when two pieces of our code must agree on it. Sort every secret by who writes it and who reads it:

| Kind | Writer | Reader | How it's named and passed |
|---|---|---|---|
| 1. A person holds it (vendor key, `DATABASE_URL`) | a person, in the backend's UI | our code | `Config` reads it once, in the layer that uses it (e.g. `packages/db`). Other readers import that layer. The name appears once. |
| 2. Made for a runtime the stack binds | the stack | a Worker or Lambda in the same stack | Pass the `Output` into the resource's `env`. No backend, no name. This is Alchemy's version of SST's `link`. |
| 3. Made for our code outside the stack's bindings | the stack, with `Infisical.Secret` | a Bun app under the runner, a script, another stack | **The reader owns the name.** The reading module exports `BOARD_TOKEN` and `BoardToken = Config.Redacted(BOARD_TOKEN)`, and the stack imports the constant. |
| 4. Made for someone else's code | the stack, with `Infisical.Secret` | Alchemy's providers in CI, a GitHub Action | The reader's name is the contract (`CLOUDFLARE_API_TOKEN`), so a string is right. |

Caveats:
- **Kind 2 covers only runtimes Alchemy binds.** The runner never opens state, so a value that `bun run dev` needs for a Bun API is kind 3. Dropping its `Infisical.Secret` would break local dev.
- **Kind 2 also avoids a real failure.** Writing a value with `Infisical.Secret` and reading it back with `Config` in the same stack fails anyway, since a value written mid-deploy isn't loaded until the next deploy.

This answers the "typed" question. Values are typed by the `Config` constructor everywhere. Names are type-checked exactly where two pieces of our code meet (kind 3), by an ordinary import. Elsewhere a name appears once, or belongs to someone else.

### 2. Import direction: infra imports down, apps never import infra

```
alchemy.run.ts ──imports──▶ infra/*.ts ──imports──▶ apps/*/src/worker.ts, packages/*/src/config.ts
       (root)                (root)                     (workspace packages: leaves)
```

- **Today.** The root composition root imports each app's Worker declaration by relative path, because a root dependency on a workspace package would be a cycle (`generators/infra/alchemy.ts`). The same holds for `monorepo-layout`.
- **Kind 3.** It reuses that edge. `infra/board.ts` imports `../packages/board-client/src/config.ts` and writes `Infisical.Secret({ name: BOARD_TOKEN, ... })`.
- **The reverse never happens.** An app needs bindings, which come through its own Worker declaration, and config, which it reads by name or from the package that owns it. Neither needs infra.
- **A stack in a workspace package** (`packages/infra`, as in Repo B) can depend on the reader with `workspace:*` instead of a relative path.

Alternatives considered:
- **A central typed declaration** (`StackSecrets.declare`, a schema in `infra/secrets.ts`). Rejected:
  - Every reader would import upward from the root, which is the cycle.
  - It would be a second list beside the backend that nothing forces into use.
  - Alchemy has no precedent for it.
  - Decision 9 already said reads are the declaration.
- **The same declaration in a leaf `@scope/secrets` package.** Rejected:
  - It is still a second list.
  - Its only consumers would be reads that already name the value.
- **Placing it in `@scope/config` to pass doctor's tooling-name rule.** Rejected: that passes the rule by naming, not design.
- **Exporting the name beside the write.** Rejected because it inverts the direction: readers would import infra.
- **Per-app declaration files** (`apps/api/src/Secrets.ts`). Not wrong, just a special case of "the module that uses it owns it". The real owner is often a shared package (`packages/db`), not an app.
- **Profiles exported from `alchemy.run.ts`** (named `env` records, `--use <name>`). Rejected: a package script would need an upward import, and the runner flags cover the need.
- **`alchemy-shell check` against a declaration.** Rejected along with the declaration: a missing value already fails at load, naming the key.

"All secrets in one place" is the backend project, filled by the IaC where a stack makes the value. In code, the complete list is what the stack imports. A central file is what creates the import cycle.

### 3. The runner: `--only` and `--timeout`, nothing else now

- **`--only NAME,...`**
  - The child gets the shell's environment plus the named values. Each value is the merged one an unfiltered run would pass.
  - It gets no `ALCHEMY_STAGE`, and no `ALCHEMY_PROFILE` unless the shell has one.
  - A name the stage didn't load fails before spawning, and so does an empty list (`--only ""`), which would otherwise start the command with no secrets.
  - This is what makes `direnv_load ... -- direnv dump` safe: direnv replaces the whole environment with the dump, so filtering anything else (Repo A's experiment wiped `PATH`) breaks the shell.
- **`--timeout <duration>`**
  - It bounds only the load.
  - It's built in rather than relying on coreutils `timeout`, which macOS lacks.
- **`Loaded N values for stage S` at info** already exists. It's the check a repo runs after setting up its profile (`bun run shell --stage prod -- true`), and it touches no state, unlike `infra:plan`.

### 4. direnv: a managed `.envrc` and a documented line, no config field

```sh
# shoemaker:begin dev-shell
use flake
# shoemaker:end dev-shell
watch_file alchemy.run.ts infra/infisical.ts
direnv_load node_modules/.bin/alchemy-shell --stage dev --timeout 5s \
  --only BOARD_URL,BOARD_TOKEN -- direnv dump || log_error "alchemy-shell: secrets not loaded"
```

The region markers are the same `# shoemaker:begin/end <id>` comments `flake.nix` uses.

- **The line runs inside the dump file, not on stdout.** It runs `alchemy-shell` with direnv's `DIRENV_DUMP_FILE_PATH`, so values never reach the terminal. They do sit in direnv's temp file for an instant, as they would with any direnv loader.
- **Rejected: `infra.devShell: { stage, only }` in `shoemaker.config.ts`.**
  - That file holds structural choices, not secret names.
  - Generating the line would make loading secrets into every agent's shell a default.
- **Why the README warns** (dev-shell spec):
  - masking is lost;
  - agents can read the values;
  - shell values override Alchemy's providers in that terminal. A shell holding dev's `DATABASE_URL` would make `alchemy deploy --stage prod` there read dev.

### 5. Owned → managed upgrades in the sync engine

Today `engine/plan.ts` only trusts regions recorded in a `managed` baseline. Against an `owned` baseline it reports every region missing, and `insertRegions` appends the region beside the old unmarked content. That leaves two `use flake` lines.

The fix is general:
- **Untouched file.** When the baseline strategy is `owned` and disk matches its recorded hash, treat the file as absent and write the managed render.
- **Edited file.** It's a conflict, as an edited owned file already is.

The edited case is expected in repos that added a varlock line by hand. Their changeset step says to rewrite `.envrc` as the region plus their own lines.

### 6. Postgres state

- **Config.** `StateStore` gains `postgres`.
- **The generated state expression.** It becomes `postgresState({ url: Config.Redacted('STATE_DATABASE_URL') })`, imported from `@alchemy.run/sql/PostgresState`.
- **Dependencies.** Sync adds `@alchemy.run/sql` (held to the Alchemy release by the existing family rule) and `@effect/sql-pg` (held to `effect`'s release by the new rule) to the root.
- **Remote store.** The remote-store checks for `secrets: 'infisical'` and `infra.ci` accept it.
- **CI needs the backend.** `infra.ci` with Postgres state requires `secrets: 'infisical'`. The deploy workflow passes only what opens the backend (`deploy-workflow.ts`), so without it CI would have no way to get the URL. Adding `STATE_DATABASE_URL` as an Actions secret was rejected: values live only in the backend.
- **The credentials stack reads the URL from the shell.** `infra/github.ts` may create the Infisical project, so its `secrets` is only the guard, and Alchemy's implicit process-environment entry is where the state URL comes from. Its state switch, which today maps only Cloudflare and AWS, gains Postgres. Its header comment and the README name `STATE_DATABASE_URL` for `infra:github`. That is a one-off workstation deploy, and the runner can't help there because the project it reads may not exist yet.
- **The URL comes from the stack's `secrets`.**
  - Locally it is read from Infisical via the profile.
  - In CI it is read from the same environment through OIDC.
  - It never appears in a workflow or a file.
- **The encryption gap is stated.** The comment beside the state expression says state holds `Infisical.Secret` values unencrypted unless the stack adds Alchemy's state encryption, and so does the changeset.
- **Rejected: a generic `'custom'` state.** It would hide the store from validation, doctor and CI generation, and Alchemy ships the real thing.

**Repo B.** Its generated `infra/infisical.ts` reads each environment's root folder, so the changeset tells it to move its values in Infisical from the old secretspec folder to the `prod` root. A folder option was rejected to keep one layout for every repo.

### 7. `stacks/` → `infra/`

- **Why.** `infra/` says what the folder is, and Alchemy's own docs deploy `--config ./infra/app.ts`.
- **What moves.**
  - The path constants (`INFISICAL_MODULE`, `INFISICAL_GUARD_MODULE`, `GITHUB_STACK`, which `infra:github` derives from).
  - The import that `alchemy.run.ts` renders.
  - The knip entry.
  - The doctor globs and reads.
  - `adopt/infer.ts`.
  - The prose.
- **Existing repos.** Sync writes the owned files in their new place and reports the old ones as orphans. Seeds (`stacks/github.ts`, `alchemy.run.ts`) need the changeset's agent steps.
- **A doctor check for a leftover `stacks/` folder** keeps a half-migrated repo from passing.
- **This repo moves too,** so its own infra matches what it generates.
- **Ordering.** Do the rename before the AGENTS.md rewrite, so that text is written once.

### 8. The CLI bundles Effect (A1) and family pins cover repo-added packages (A2)

- **A1.**
  - tsdown `alwaysBundle` covers `effect` and `@effect/*`, with `bun` external. The bin grows from about 0.5 MB to 1.8 MB.
  - The declarations still import Effect, so a host's types stay single-copy.
  - The changeset says to bump shoemaker, install, then run `bun run shoemaker:sync`, matching AGENTS.md. The newly installed CLI is the bundled one, so this works even when coming from 0.2.15, whose own CLI isn't bundled. The `bunx` advice existed only because the old CLI couldn't run mid-upgrade.
- **A2.** `isFamilyPackage` covers Effect and Alchemy, and sync passes the root catalog's keys as installed packages.

### 9. Doctor: fix text for root dependencies, wider retired-manager check

- **A4: fix text, no allow-list.** The `monorepo-layout` failure gets a fix naming `packages/integration` for cross-package tests. An allow-list would make the root a package that apps' tests depend on, which is the upward edge the layout forbids.
- **The retired-manager check also covers:**
  - an `.envrc` that runs `varlock` or `secretspec` (it loads nothing silently once they're uninstalled);
  - `flake.nix` installing them;
  - `.infisical.json`, which exists only for the Infisical CLI and carries the instance address.

### 10. Held until Alchemy answers: multi-stage reads

Two shapes are specified here but not built. They will be built as described if Alchemy says it has no plan:

- **`StackSecrets.at(stage)`**, for Effect scripts.
  - It is a combinator that answers a `Config` read from a chosen stage's `secrets`, loading the entrypoint by path (as `--config` does, so nothing imports upward).
  - It loads each stage once, in-process, and the values stay `Redacted` and never reach `process.env`.
  - A copy script then reads `Config.Redacted('DATABASE_URL').pipe(StackSecrets.at('prod'))` and the same for staging.
  - **Pinned reads ignore the shell.** A stage written in code is a stronger statement than an inherited environment, and a direnv shell holding dev's value must not make a prod read silently return dev.
- **`--only ALIAS=stage:NAME`**, for any other command.
  - Several stages are loaded, and each named value is exported under its alias.
  - Masking covers every stage's values.

**The question for Alchemy upstream:** how should one-off local scripts get a stage's secrets, and two stages at once? An `alchemy shell [--stage] [--only] -- cmd` command, or a programmatic loader returning a stage's `ConfigProvider` without state, would let shoemaker delete `packages/alchemy/shell`.

## Risks / Trade-offs

- **[Risk] A loaded dev shell overrides Alchemy's providers.** Prod deploys in that terminal would read dev's values for the loaded names. → Mitigations:
  - the README warning;
  - the example loads two named values, never a stage;
  - the runner already logs shell overrides by name.
- **[Risk] Bundled Effect makes the bin larger, and a host's `effect` and the CLI's can differ.** → The CLI exchanges no Effect values with host code at runtime (it reads files and spawns processes). The declarations still import the host's Effect.
- **[Risk] State stores hold stack-written secrets unencrypted.** Postgres state puts them in a database the repo runs itself. → The gap is stated in the generated comment and the changeset. Encryption is a follow-up change.
- **[Risk] Postgres state's format change** (a renamed column) needs every machine and CI job on the same Alchemy release. → Alchemy is already held to one release per repo, and the changeset says to upgrade all machines together.
- **[Risk] Repos skip the rename's agent steps.** → Doctor fails on a leftover `stacks/` folder, and the old owned files are reported as orphans.
- **[Trade-off] Kind 1 names stay unchecked strings.** Accepted: there's nothing to check them against, and they appear once.

## Migration Plan

The changeset carries numbered agent steps:

1. Bump shoemaker, run `bun install`, then `bun run shoemaker:sync`. `bunx` is not needed.
2. **`.envrc`.**
   - If sync reports a conflict, rewrite it as the shoemaker region plus the repo's own lines.
   - Replace any `varlock` or `secretspec` line with the README's `alchemy-shell --only` line, if the repo needs values in its shell.
3. **`stacks/` → `infra/`.**
   1. `git mv stacks/github.ts infra/github.ts`.
   2. Change `alchemy.run.ts`'s import to `./infra/infisical.ts`.
   3. Move any other hand-written stack file.
   4. Delete the orphaned `stacks/` files.
   5. Run sync and `sync --check`.
4. **A repo with its own Postgres state.**
   - Set `infra.state: 'postgres'` and `secrets: 'infisical'`.
   - Put `STATE_DATABASE_URL` in Infisical.
   - Move values the old tool kept in a subfolder to the environment root.
   - Delete `.infisical.json` and any hard-coded Infisical address; it comes from `INFISICAL_DOMAIN` and the alchemy profile.
   - Set up the alchemy Infisical profile.
5. **Confirm the login.** Run `bun run shell --stage prod -- true` and check that it logs `Loaded N values` with N above zero. It touches no infrastructure.
6. Run `shoemaker doctor`.

Rollback: pin the previous shoemaker version and restore the old files from git.

## Open Questions

- What Alchemy upstream plans for one-off scripts and multi-stage reads (Decision 10). The answer decides whether the held shapes are built here or replaced by theirs. It doesn't change anything else in this change.
