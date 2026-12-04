# Design

## Context

- `alchemy-shell` (`packages/alchemy/shell`) already loads a stage's values without state. `loadStackSecrets` imports the entrypoint with `Alchemist.importStack`, which returns only the default export. It builds each `secrets` entry over an empty base, and keeps `loaded` (from sources) apart from the merged `env` (sources plus shell).
- `Infisical.Secrets(...)` returns an `InfisicalSecretsProvider` that carries only a layer. Its project and environment can't be read back, so a writer can't find out from the stack where to write.
- Infisical's loader keeps empty strings (`preserveEmptyStrings: true`), so an empty row loads as `""`.
- `Infisical.Secret` requires `value` and rewrites it on every deploy that differs. Its `SecretNotOwned` refuses a row the stack didn't tag.
- An Effect v4 `Config` is a fresh object built on a shared prototype (`Config.ts`, `make`). It is an `Effect`, so yielding it reads it. `Config.schema(codec, name)` builds one from an Effect Schema. Combinators like `pipe(Config.withDefault)` return a new object.
- `shoemaker-alchemy/infisical` already logs in the way upstream does: `providers()` stacks `Credentials.fromAuthProvider`, `InfisicalAuth`, `ProfileStoreLive` and `CredentialsStoreLive`.
- Upstream's `AuthProvider.ts` reads `INFISICAL_TOKEN`, `INFISICAL_IDENTITY_ID` (OIDC) and `INFISICAL_API_URL` from the environment.
- `alchemy.run.ts` is a seed, so existing repos only get the new export through the changeset's steps. `infra/infisical.ts` is owned.
- This change builds on `infra-secrets-follow-ups`: the four kinds of secret, `infra/`, Postgres state. Its delta specs assume that change is archived.

## Goals / Non-Goals

**Goals:**
- One concept: every secret our code reads is a `Secret`. Who fills it, a person or the stack, is a property.
- A repo whose readers aren't Effect code gets the same check and set as one whose readers are.
- No new file format, no new binary, no state for anything but infrastructure.
- A repo adopting shoemaker can pick its state store from the README alone.

**Non-Goals:**
- A doctor check for inline `Config` reads that bypass a definition. Infra files, tests and Worker bindings read `Config` legitimately, so wait for real repos to show what to exclude.
- `unset` and `list`. The Infisical UI deletes, and `check` lists every definition with its status.
- Writers for backends other than Infisical, or a writable provider interface upstream.
- Creating empty rows in the backend for undefined values. That was rejected because empty values pass `Config` and break missing-value errors.

## Decisions

### 1. A definition is a `Config` with metadata, not a wrapper
`Secret.redacted(name, options)` builds `Config.schema(...)` for the name and attaches the definition to that fresh object under a symbol: name, description, schema, stages, `filledBy`, optional. `yield* MacSigningP12` reads it, and the tools find the metadata on the same value.

The options are:
- `description` (required);
- `schema` (applied to the string before redaction; `Schema.NonEmptyString` by default);
- `stages`;
- `filledBy` (`'person' | 'stack'`).

`Secret.optional(definition)` makes a missing value read as `Option.none()` and pass `check`. It's a combinator rather than an option so the read's type follows from it without overloads. A URL is read with `Schema.URLFromString`.

Everything a definition needs goes in its options. Piping a `Secret` through `Config` combinators returns a plain `Config` and drops the metadata, so the docs say not to.

*Spike result (task 1.1):* on the pinned Effect, `Config.schema` returns a fresh, extensible object. A symbol property attached to it survives, and yielding it reads the value (a `Redacted` for `Schema.Redacted`). `ConfigProvider.fromEnv` treats `""` as absent unless `preserveEmptyStrings` is set, as Infisical's provider does. So the tools classify from the raw loaded value, not from the parse alone.

*Alternatives:*
- **An object with a `.config` field.** It works, but every read gains noise.
- **A global registry filled as modules load.** It's hidden mutable state, and a module nobody imports silently drops out.
- **A schema file** (`.env.schema`, TOML). That is the new format this change exists to avoid.

### 2. The entrypoint exports the collection
`alchemy.run.ts` exports `secretDefinitions = Secret.all([RootSecrets, DbSecrets], { store })`. `Secret.all` takes module namespaces, keeps every exported `Secret`, and fails on a duplicated name. The runner imports the entrypoint module once (ESM caches it, so the stack isn't built twice), reads the default export as today, and reads `secretDefinitions` beside it.

*Spike result (task 1.4):* `Alchemist.importStack` imports the entrypoint through the `StackModuleLoader` reference (`alchemy/Alchemist/Entrypoint`, which the runner's tests already use to inject stacks) and keeps only the default export. The runner wraps the current loader to keep the module namespace it returns, then reads `secretDefinitions` from it. There's one import and no second evaluation, and stacks injected in tests work unchanged. A fixture that counts evaluations proves this (task 3.1).

This is the downward edge Decision 2 of `infra-secrets-follow-ups` allows: "in code, the complete list is what the stack imports". Packages never import it.

*Alternatives:*
- **Definitions inside `Alchemy.Stack` options.** Alchemy's types have no place for them.
- **A separate `secrets.config.ts` the runner finds.** That's a second entrypoint, and `--config` would need a sibling.
- **Globbing for `secrets.ts` files.** It's magic, and it would collect files the stack never uses.

### 3. Definitions live with their reader; root `secrets.ts` is for readers outside packages
A package defines what it reads, so its Workers and scripts import the definition downward. Root `secrets.ts` (a seed) holds values that scripts, builds, MCP servers and CI read. In a game client that's nearly all of them; in an app monorepo, usually a handful. Shoemaker-owned definitions (`STATE_DATABASE_URL` under Postgres state) live in the owned `infra/infisical.ts`.

`Secret.all` takes modules, not a list of definitions, so adding a secret to a collected module needs no edit to `alchemy.run.ts`.

### 4. `stages` are stage names, matched exactly
`stages: ['prod']` means only stage `prod` needs the value. Omitted means every stage. Non-prod stages are dynamic (`dev_$USER`, `pr-42`), so a value needed outside prod is required everywhere.

*Alternative:* backend environments (`prod`, `dev`). Rejected because they're backend-specific, and the runner and Alchemy already speak in stages.

### 5. `check` reads sources; the runner's pre-check reads what the command gets
- **`check`** evaluates definitions against `loaded`, the values from the stack's sources (the shell only where the list places it). That way a local export can't hide a value the backend lacks.
- **The pre-check before a command** evaluates the merged environment, the same values the command will receive.

Both classify a failure from the raw value first: no key means missing, and `""` means empty. Only then is the value parsed with the definition's schema, where a failure means invalid.

*Spike result (task 1.2):* Effect's default issue messages state the expectation ("Expected a valid URL string", "Expected a string matching the RegExp ^sk_", "Expected \"a\" | \"b\"") without the input. A custom message or transformation could still include it. So the report keeps the issue's first line, the expectation, and replaces every occurrence of the value with `<redacted>` before printing. A test with a marker value proves no part of it reaches the output.

Names that `loaded` holds but no definition names are listed at info in `check` only.

### 6. `set` writes through a store the definitions carry
A store is a small interface: `target(stage)` gives the project, environment and path for logs; `exists(name, stage)`; and `write(name, value, comment, stage)`. `InfisicalStore` (in `shoemaker-alchemy/infisical`) implements it with distilled's `getSecretByNameV4`, `createSecretV4` and `updateSecretV4` (type `shared`). It logs in the way `Infisical.Secrets` does, through public APIs:
- `resolveProviderConfig("Infisical")` (`alchemy/Auth/Resolve`), with `InfisicalAuth` and `CredentialsConfig`;
- a base provider pinned to the runner's `--profile`;
- `fromApiKey` for distilled's client;
- the `Alchemist.Services` that `runCli` already provides.

It runs the repo's `infisicalGuard` first (*task 1.3*: this path is proven by construction and against the fake Infisical server; a live login against a real project is left for the first migration). An approval-policy response fails naming the approval, as `Infisical.Secret` does.

The generated `infra/infisical.ts` exports `infisicalTarget(stage)`. `stageSecrets` and the store both call it, so reads and writes can't diverge. `set` writes no Alchemy tags: the row is a person's, and `Infisical.Secret` would refuse it, which is correct, because `set` already refuses `filledBy: 'stack'`.

*Alternatives:*
- **Reading the target back out of `Infisical.Secrets`.** Impossible: the provider carries only its layer.
- **A separate `alchemy-secrets` binary.** It would mean two tools with duplicated flags. Subcommands of `alchemy-shell` share `--stage`, `--profile`, `--config` and the loader.
- **The Infisical CLI.** Retired: it needs `.infisical.json` and its own login.

### 7. Input handling for `set`
Non-terminal stdin is read to its end. Empty input fails at once, so nothing hangs. A terminal gets a prompt that doesn't echo. One trailing `\n` or `\r\n` is trimmed unless `--raw` is passed. Then the value is validated against the definition's schema, and an existing value needs `--replace`.

AGENTS.md tells agents to pipe a file and never `echo` a value, because the command line lands in the transcript.

### 8. Local state is allowed exactly when nothing deploys
`secretsProblem` allows `state: 'local'` with `secrets: 'infisical'` when `deploy` is `'none'` and `infra.ci` is unset. Its comment is corrected: loading never touches state. The stack comment from the spec states the cost. `init` offers `local` first for `deploy: 'none'`. `adopt` already infers local state from `localState()`, which is now valid in this case.

Doctor doesn't try to detect resources in a local-state stack. Statically, any `infra/*.ts` could make one, so the comment and the README carry this instead.

*Alternative:* `state: 'none'`. Rejected: Alchemy's stack still wants a state layer, and local state that stays empty is the same thing without a new value.

### 9. The README tells an adopting repo what to choose
A new README section, "Secrets and state", replaces the long `secrets` bullet with a short pointer. It holds:

1. **A table: kind of repo → config.**

   | Kind of repo | Config |
   |---|---|
   | deploys from GitHub CI | remote state + `infra.ci` |
   | deploys from workstations only | remote state |
   | only uses secrets (a game client, a scripts repo, a desktop app) | `deploy: 'none'` + local state |
   | manages its own Infisical project or identities | remote state |

2. **What local state means across machines:**
   - another machine needs `--adopt` for resources with fixed names;
   - resources with generated names get duplicated;
   - removing a resource from code leaves it orphaned;
   - there's no lock;
   - committing `.alchemy/` trades this for plaintext outputs and merge conflicts.
3. **Sharing one remote store between repos:** state is kept per stack name and stage (*spike result, task 1.5*: Alchemy's `StateService` is keyed by `(stack, stage)` in every store, and Postgres state's tables and advisory locks use the same key). Distinct stack names share safely, and both repos stay on shoemaker's one Alchemy release.
4. **Defining, checking and setting secrets:** `Secret`, `secrets:check`, `secrets:set`, `filledBy`.
5. **CI outside GitHub** (*spike result, task 1.5*): credentials in the environment always win, CI or not. That means `INFISICAL_TOKEN`, or `INFISICAL_IDENTITY_ID` with a platform OIDC token, which Alchemy detects on GitHub Actions, GitLab CI, Vercel and GCP; elsewhere the token goes in `INFISICAL_OIDC_TOKEN`. With `CI=true` and neither, the login fails, because profiles are skipped in CI. Without `CI`, the runner account's alchemy profile is used. On a runner without OIDC, then, the job either mints `INFISICAL_TOKEN` with a universal-auth login request, or runs with a profile under the runner's account and `CI` unset.
6. **Adopting an existing Infisical project:** `Infisical.Project` with delete protection, deployed once with `--adopt`, in a stack with remote state.

It names no private repo. `packages/alchemy/README.md` documents the `Secret` API and the `check` and `set` commands.

## Risks / Trade-offs

- [`Config` internals: attaching metadata to a `Config` object relies on it being a plain extensible object] → The spike proves it on the pinned Effect. A test yields a `Secret` and reads its metadata, so an Effect bump that breaks this fails `bun run test`.
- [A schema error leaks a value] → Classify from issue types and print only annotations. A test feeds a value-bearing invalid URL and asserts the output doesn't contain it.
- [The pre-check makes `dev` fail for a value the developer doesn't need] → `stages`, `optional`, `--only` and `--no-check`. The failure lists every value at once with descriptions, so one `secrets:set` round fixes it.
- [The Infisical identity in a profile can read but not write] → `set` fails with Infisical's permission error, naming the project and environment. The README says `set` needs write access.
- [Alchemy betas move auth internals] → `InfisicalStore` reuses the layers `providers()` already pins, and the runner's tests run against the catalog's Alchemy.
- [`alchemy-shell` on a Windows CI runner is unproven] → Spike step. The README documents only what was proven.
- [Inline `Config` reads drift from definitions] → An undefined read still fails at load and names its key, as today. The doctor check waits for real false-positive data (Non-Goals).

## Migration Plan

Patch changesets for `shoemaker` and `shoemaker-alchemy`. `alchemy.run.ts` is a seed, so the `shoemaker` changeset carries numbered steps for an agent:

1. Update the shoemaker packages and run `bun run shoemaker:sync`. That rewrites `infra/infisical.ts`, creates `secrets.ts` if missing, and adds the `secrets:*` scripts.
2. In `alchemy.run.ts`, add `export const secretDefinitions = Secret.all([...], { store: infisicalStore })` with the exact import lines.
3. For each value a person holds, define a `Secret` in the package that reads it, or in `secrets.ts` for scripts, builds and tools. Replace inline `Config.Redacted('NAME')` reads with the definition. Add the package's module to `Secret.all`.
4. For each value a stack writes with `Infisical.Secret` for our own code, define it with `filledBy: 'stack'` in the reader, and take the name from it in infra.
5. Run `bun run secrets:check --stage prod`, and once at a dev stage. Fill what's missing with `bun run secrets:set NAME --stage <stage> < file`.
6. Add `bun run secrets:check --stage prod` to CI before deploys and releases.
7. A repo that deploys nothing may switch to `state: 'local'`.

Rollback: definitions are additive. Removing the `secretDefinitions` export turns off the check and `set`, and reads keep working as plain `Config`.

