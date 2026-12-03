# Design

## Context

- **What varlock and secretspec still do.** Since `alchemy-infisical-secrets`, the `infra:*` scripts run alchemy bare and the stacks load Infisical themselves (`stacks/infisical.ts`, owned). varlock and secretspec are left with:
  - `withSecrets` (`generators/shared.ts`), which wraps a Bun `effect-api` app's `dev` and `apk:<app>`;
  - varlock's Vite plugin, on non-Cloudflare `tanstack-start`;
  - `.env.schema` / `secretspec.toml`, rendered from the `EnvVar` model;
  - the `env-access/no-raw-env-access` lint rule;
  - the doctor checks in `secrets-backend.ts` and `security.ts`.
- **What Alchemy 2.0.0-beta.88 offers** (read in `node_modules/alchemy/src`):
  - `Alchemy.Stack(...)` attaches the declared `secrets` to the stack value (`Stack.ts`). `Alchemist.importStack(path)` returns that value (`Alchemist/Entrypoint.ts`).
  - Each `secrets` entry is a `Provider` (`{ _tag, layer }`) or a bare layer. Each one reads the configuration assembled so far and provides the merged result.
    - `stackConfigLayer` (`Util/ConfigProvider.ts`) folds them in order, appends `ProcessEnv()` unless listed, and pins `ALCHEMY_PROFILE` to `--profile` or the shell.
    - `resolveSecretsOption` evaluates the `({ stage }) => ...` callbacks.
  - Providers need `Stage`, `Stack`, `AlchemyContext`, `FileSystem`, `Path`, `HttpClient`, `ChildProcessSpawner`, `SecureRandom`, `AuthProviders` and `ProfileStore` (`Secrets/Provider.ts`).
    - `Alchemist.layer()` (public) provides most of these.
    - `AuthProviders` comes from the internal `authRegistryLayer`.
  - Every provider ends in `ConfigProvider.fromEnv({ env })`, a trie split on `_`. `Secrets/Log.ts` has `envKeys`, which walks one back into names.
  - Effect's `ConfigProvider.orElse` answers `load([])` from the first provider with a root, so the folded provider cannot list keys. Only each entry's own provider can.
  - The CLI's flags live in `Cli/commands/flags.ts`:
    - `--stage`, defaulting to `$ALCHEMY_STAGE` or `dev_$USER` for dev, with a name pattern;
    - `--profile`, defaulting to `$ALCHEMY_PROFILE` or `default`;
    - `--config`/`-c`, defaulting to `alchemy.run.ts`, resolved from the current directory with no walking up.
  - Alchemy has no command that starts a process with a stack's values. `bin/exec.js` is `alchemy dev`'s internal child.
- **shoemaker-alchemy** already holds Infisical resources upstream lacks (`infisical/`, with an `UPSTREAM.md`). The CLI depends on it for `stacks/github.ts`, and `versions.ts` pins it.

## Goals / Non-Goals

**Goals:**
- One `secrets` list serves deploys, local app processes and one-off commands.
- The runner is shaped like an upstream `alchemy shell` would be, so dropping it for upstream's takes one generator function plus a changeset.
- Every varlock and secretspec trace leaves the generators, the doctor, the oxlint config and the README.

**Non-Goals:**
- A second backend. The config's values leave room for one, but only `infisical` ships.
- Filing or tracking an upstream issue.
- State encryption for the Cloudflare state store. It's noted under Risks.
- Changing how Workers get values in `alchemy dev` or on deploy. Alchemy already binds them.

## Decisions

### 1. The runner is a shoemaker-alchemy bin, `alchemy-shell`

It lives in `packages/alchemy/shell/`:
- `src/` holds the command and the loader;
- `UPSTREAM.md` says it's shoemaker's own, with no upstream issue, and what replaces it;
- it is exported as `shoemaker-alchemy/shell` and run through `"bin": { "alchemy-shell": ... }`. The publish manifest swaps the bin to `dist`, as it does `exports`.

It is an `effect/cli` command with Alchemy's flag definitions copied as they are (`--stage` with its pattern and dev default, `--profile`, `--config`/`-c`, `--log-level`), then `--` and the command.

- *Alternative: an owned `stacks/shell.ts` generated into every repo.* Rejected: the same code would live in every repo, tested only in e2e. A package is unit-tested once, and a host updates it with a version bump.
- *Alternative: `alchemy state`-like output to an env file, then `--env-file`.* Rejected: it writes plaintext values to disk.
- *Alternative: the Infisical CLI.* Rejected: it ties every script to one backend, which is what this change removes.

### 2. Loading: each entry on its own, merged in list order

1. Resolve the entrypoint (`resolveStackEntrypoint`, then `importStack`) and read `stack.secrets`. A stack with no `secrets` loads only the shell.
2. Evaluate the option with `resolveSecretsOption`, under `Stage` set to the flag's stage, `Stack` set to `{ name, stage }`, and `AlchemyContext`.
3. For each entry, in order:
   - build `entry.layer` (fresh) over an empty `fromEnv({ env: {} })` base, with `ALCHEMY_PROFILE` pinned as `stackConfigLayer` pins it;
   - walk the result with an `envKeys`-style walker that also reads values.
   - Pass-through entries (`infisicalGuard`, `missingProject`, the local `ciFolder`) run their checks and add nothing.
   - A `ProcessEnv` entry contributes the shell's environment at its position. Without one, the shell is added last.
4. Merge left to right, later wins. Add `ALCHEMY_STAGE`, then start the command.

Using Alchemy's own `resolveSecretsOption`, `ProcessEnv` tag and providers, rather than calling Infisical, is what makes the runner backend-agnostic and keeps its precedence identical to a deploy's.

- *Alternative: walk the folded provider once.* It doesn't work: `orElse` stops at the first root, so only the shell's names would come back.
- *Alternative: list the repo's declared names (the `EnvVar` model) and load each through the folded provider.* Rejected: variables a repo adds in Infisical without telling shoemaker would be missing, and it ties the runner to shoemaker's model rather than the stack.

### 3. Services: Alchemy's own layer, plus its auth registry

The runner provides `Alchemist.layer()`, then `Stage`, `Stack` and `AuthProviders`. It provides no `providers` layer and no state store, so it can't plan, deploy or open state.

`AuthProviders` comes from `authRegistryLayer` (an `alchemy/Alchemist/AuthRegistry` subpath import, as `stacks/infisical-guard.ts` already imports `alchemy/Auth/Profile`). Task 1 is a spike that proves Infisical's login (profile universal-auth and `INFISICAL_TOKEN`) works there. If the registry needs the stack's `providers` layer, the runner builds that layer only in Alchemy's discovery mode (`SuppressMissingProviderConfig`), which sends no request.

### 4. Starting the command

Effect's `ChildProcessSpawner` (from `PlatformServices`) starts the command with stdio inherited and `env = merged`.
- The child is spawned with `detached: false`. Effect detaches by default outside Windows, which puts the child in a new session with no controlling terminal: `/dev/tty` prompts fail and Ctrl+Z can't reach it.
- Attached, the child is in the terminal's foreground group and gets Ctrl+C itself. So in a terminal (any stdio a TTY), the runner catches SIGINT with a no-op listener rather than forwarding it, or the child would get it twice. It uses a JS listener, not SIG_IGN, which would be inherited across exec.
- Without a terminal, SIGINT is forwarded. SIGTERM and SIGHUP are always forwarded.
- The runner waits, then exits with the child's code, or 128 + the signal number.
- When the shell replaces a loaded value, the replaced names are logged at info. `--profile` reaches the child as `ALCHEMY_PROFILE`, as the stage does as `ALCHEMY_STAGE`.
- Errors print the source's message only. Values never reach a log: names go through the debug log, as `logLoadedKeys` does.
- Keys that don't survive the `_`-split trie (a leading `_`, or `__`) are a documented limit. Shell-style names do survive.

### 5. Config: `secrets: 'infisical' | 'none'`

- `SecretsManager` becomes `Literals(['infisical', 'none'])`.
- `load.ts` checks the raw value first: `'varlock'` or `'secretspec'` fails with a tagged `RetiredSecretsManager` that names the new values and the changeset's migration steps.
- A config problem (like `infraCiProblem`) rejects `'infisical'` without `infra.kind: 'alchemy'`, or with `state: 'local'`.
- `defaultConfig` becomes `secrets: 'none'`, because its infra is `none`.
- The wizard asks about secrets only after alchemy with a remote state is chosen, offers `infisical` / `none`, and defaults to `infisical`.
- `readsInfisical` becomes `secrets === 'infisical'`.
- Adopt infers `infisical` when an `alchemy.run.ts` or `stacks/infisical.ts` mentions `Infisical.Secrets`, and `none` otherwise.

### 6. Generators

- **`withSecrets(config, command, { stage?, root? })`** becomes the one place that emits the runner: `alchemy-shell [--profile p] [--stage s] [-c <root>/alchemy.run.ts] -- <command>`. Switching to an upstream command later means changing this function.
- **Root scripts.** A `shell` script runs `alchemy-shell` with the profile. `bun run shell --stage prod -- psql` appends the rest. shoemaker-alchemy becomes a root devDependency whenever `secrets` is `infisical`, not only with `infra.ci`.
- **effect-api:** `dev` goes under the runner with `-c ../../alchemy.run.ts`, and the `varlock.loadPath` package key goes away.
- **tanstack-start**, off Cloudflare: `vite dev` goes under the runner, and the Vite plugin and its packages go away. The Cloudflare target is unchanged: `alchemy dev` binds values there.
- **expo-release:** `apk:<app>` becomes `nix develop .#android --command alchemy-shell --stage prod -- bun run --cwd <dir> build:apk`. The README text says Infisical `prod`.
- **Removed from `secrets/`:** the varlock and secretspec renderers, `secretsTooling`, and `APP_ENV`.
- **The `EnvVar` model stays.** It still feeds turbo `env` and nx inputs. Fields only the renderers read are dropped. turbo's `globalEnv: ['APP_ENV']` and nx's `{ env: 'APP_ENV' }` go away.
- **AGENTS.md** (the secrets region) and the README section say where values come from (the stack's `secrets`), how to read them (`Config`), run with them (`bun run shell`) and write them (`Infisical.Secret` from a stack, or the Infisical UI for a value only a person has).

### 7. Doctor

- **`secrets-backend.ts`** is rewritten around three checks:
  - leftover retired-manager files or packages;
  - any dotenv assignment (all repos);
  - a stack that lists `Secrets.DotEnv`.
- The varlock plugin and secretspec provider tables go away.
- **`security.ts`:** the "secrets manager when the repo reads env" check and the raw-`process.env` scan go away. The dotenv check covers the first, and the second existed only to steer code to varlock's `ENV`.
- **`alchemy-secrets.ts`** keys off `secrets === 'infisical'`.

### 8. shoemaker-oxlint-config

- The `varlock` option, the `env-access/no-raw-env-access` rule and the local plugin behind it go away.
- `effecttsgo/process-env-in-effect` goes from `off` (off only because `env-access` owned `process.env`) to `error` for every host, so Effect code reads `Config`.
- `effecttsgo/process-env` stays off: Vite, Expo and plain scripts read `process.env`, which the runner fills.
- A host that passes `varlock: true` gets a type error, and the changeset says to delete the option. The change ships as a patch, per the repo rules.

### 9. What to take from varlock and secretspec

Their features were checked against Alchemy, Effect `Config` and the runner (reference sources in `.external/references/{varlock,secretspec}`).

**Already covered, so dropped:**
- types, enums, defaults and optional keys (`Config` combinators);
- `@currentEnv`, profiles and per-env files (stages and the `secrets` callback);
- plugins and providers (any `ConfigProvider` layer);
- `run` and `printenv` (the runner);
- secretspec's `generate` (stacks create values and write them with `Infisical.Secret`).

**Adopted:**
- **Masking captured output.** Both tools redact values in a child's output, and agents read the runner's output. Only piped streams are masked, so `psql` and dev servers in a terminal keep their TTY.
  - The masker keeps a tail of (longest value − 1) bytes between chunks, so a value split across writes is still caught.
  - Values shorter than 8 characters (`true`, `3000`) are skipped, to avoid garbling ordinary output.
  - Shell values aren't secrets the runner loaded, so they aren't masked.
- **Turbo pass-through.** varlock's monorepo guide covers turbo's strict env mode. The runner runs inside turbo tasks, so `HOME`, `USER`, `ALCHEMY_*` and `INFISICAL_*` join `globalPassThroughEnv` (pass-through, not `env`: none of them should key the cache).
- **`Config` enforced in Effect code** (Decision 8), in place of varlock's `ENV`-only rule.

**Deferred** (follow-ups that need no change to this design):
- a value scan of committed files and `dist`, using loaded values (`varlock scan`);
- `--only <KEY...>`;
- an `--explain` report of which source each key came from.

**Rejected:**
- *A generated per-app `Config` module from `EnvVar`.* An app's own `Config` reads are its declaration, and `EnvVar` only knows the keys shoemaker contributes.
- *Stripping the provider's credentials from the child's environment.* The credentials are already in the shell that started the runner, and stripping them would need backend-specific names in a backend-agnostic runner.
- *Interactive prompts and `import`/`set`.* Infisical's UI holds values, and agents can't answer prompts.
- *Patched console and HTTP leak detection.* It costs at runtime, and varlock's own Cloudflare docs say it doesn't work under Alchemy.

## Risks / Trade-offs

- [The auth registry is internal and may move between betas] → The spike pins how it's built. The runner's test runs against the catalog's Alchemy, so an Alchemy bump that breaks it fails `bun run test`, which `update-versions` already runs.
- [Per-entry walking depends on providers ending in `fromEnv`] → All of Alchemy's do. The walker is the same as `Secrets/Log.ts`, and a provider it can't walk yields no keys and logs that at debug.
- [A prod command is one flag away] → `--stage prod` is explicit, never a default. The runner logs `Loaded <n> values for stage prod` at info, so the stage is always visible.
- [Values reach the child's environment in plaintext] → That is the point of the runner and the same as every process host. Nothing is written to disk.
- [Cloudflare state stores `Infisical.Secret` values unencrypted (beta.88 notes: only AWS stores encrypt by default)] → Out of scope here. A follow-up can add `StateEncryption` to `Cloudflare.state()`.
- [Hosts that read `ENV` from `varlock/env` break when varlock is removed] → The migration steps rewrite those reads: Effect code to `Config`, other code to `process.env`, which the runner fills.

## Migration Plan

The changeset carries numbered steps for a coding agent in an older repo:

1. **Config.**
   - If `secrets` is `'varlock'` or `'secretspec'` and infra is alchemy with remote state, set `secrets: 'infisical'`.
   - If the repo needs secrets without alchemy, add `infra: { kind: 'alchemy', deploy: 'none', state: 'cloudflare' | 'aws', infisicalProject }`.
   - Otherwise set `'none'`.
2. **Values.** Check that every value in `.env.schema` defaults, `secretspec.toml` defaults or any dotenv file is in Infisical. Ask the person to move any that aren't, and never print them.
3. **Delete:**
   - `.env.schema`, `secretspec.toml` and every dotenv file except `.env.example`;
   - the `varlock` / `@varlock/*` dependencies and every `varlock` key in `package.json`;
   - `varlockVitePlugin` in a seed Vite config;
   - `APP_ENV` reads;
   - `secretspec` in `nixPackages`;
   - the `varlock` option passed to `shoemaker-oxlint-config`.
4. **Code.** Replace `import { ENV } from 'varlock/env'`: Effect code reads `Config`, other code reads `process.env`.
5. **Sync.** Run `shoemaker sync`, which rewrites the scripts to `alchemy-shell` and adds the `shell` script. Then run `bun install`.
6. **Check.** Run `shoemaker doctor` until it passes. If the profile has no Infisical login, set it up with the command `stacks/infisical.ts` names.
7. **Prove it.** Run `bun run shell -- bun -e 'console.log(Object.keys(process.env).length)'`. It prints a count, never values.

Rollback: pin the previous shoemaker version. The steps only delete files that git still has.
