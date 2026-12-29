# alchemy-secrets Specification

## Purpose

Defines where a generated repo's alchemy stacks get their `Config` values: from the repo's Infisical project, loaded by alchemy itself, locally through a guarded alchemy profile and in CI through the platform's OIDC token.

## Requirements

### Requirement: The app Stack loads its secrets from Infisical
When the repo sets `secrets: 'infisical'`, the generated app Stack SHALL load its `Config` values from the Infisical project named by `infra.infisicalProject`. Stage `prod` SHALL read Infisical environment `prod`; every other stage SHALL read `dev`. A repo with `secrets: 'none'` SHALL generate a Stack that declares no secret source.

#### Scenario: Production deploy reads prod
- **WHEN** the Stack is deployed at stage `prod`
- **THEN** its `Config` values come from Infisical environment `prod` of the configured project

#### Scenario: Preview reads dev
- **WHEN** the Stack is deployed at stage `pr-42`
- **THEN** its `Config` values come from Infisical environment `dev`

#### Scenario: No secrets manager
- **WHEN** sync generates an alchemy repo with `secrets: 'none'`
- **THEN** the Stack declares no secret source and installs no Infisical package

### Requirement: The Infisical project is configured once
`infra.infisicalProject` SHALL hold the Infisical project's UUID, and every generated stack SHALL take the project from it. `shoemaker doctor` SHALL fail for a repo with `secrets: 'infisical'` while it is unset, and a stack run without it SHALL fail before contacting Infisical.

#### Scenario: Project unset
- **WHEN** doctor runs on a repo with `secrets: 'infisical'` and no `infra.infisicalProject`
- **THEN** it reports a failure that names `infra.infisicalProject` in `shoemaker.config.ts`

### Requirement: CI also loads the CI folder
When the app Stack runs in GitHub Actions with a Cloudflare deploy target, it SHALL also load Infisical environment `prod`, folder `/ci`, after the stage's environment. Outside CI, it SHALL NOT load `/ci`.

#### Scenario: CI deploy
- **WHEN** the deploy workflow deploys stage `pr-42`
- **THEN** the Stack's values come from environment `dev`, and its Cloudflare credentials from `prod` `/ci`

#### Scenario: Workstation deploy
- **WHEN** a developer runs `bun run infra:deploy`
- **THEN** nothing is read from `/ci`, and Cloudflare is reached with the developer's profile

### Requirement: No local file supplies deploy-time values
A Stack that loads its secrets from Infisical SHALL NOT read `.env` or any other dotenv file. Variables exported in the process environment SHALL still override Infisical's values.

#### Scenario: A stray .env is ignored
- **WHEN** a `.env` file in the repo sets `API_KEY` and the Stack is planned
- **THEN** the Stack's `API_KEY` comes from Infisical, not the file

#### Scenario: One-off override
- **WHEN** a developer runs a deploy with `API_KEY` exported in the shell
- **THEN** the shell's value wins over Infisical's for that run

### Requirement: Infra scripts run alchemy directly
The root `infra:*` scripts SHALL invoke alchemy directly, with no runner around it and no `APP_ENV`. The scripts that run app processes locally SHALL run under `alchemy-shell`. With `infra.profile` set, every script a workstation runs (`infra:*`, `infra:github`, `shell` and the runner-wrapped app scripts) SHALL pass that alchemy profile, and no command CI runs SHALL name a profile.

#### Scenario: Deploy script
- **WHEN** sync generates a repo with `secrets: 'infisical'`
- **THEN** `infra:deploy` runs `alchemy deploy --yes --stage prod` with nothing around it, and each Bun `effect-api` app's `dev` script runs under `alchemy-shell`

#### Scenario: A named profile
- **WHEN** a config sets `infra.profile: 'work'` with `infra.ci`
- **THEN** `infra:dev`, `infra:plan`, `infra:deploy`, `infra:destroy`, `infra:github` and `shell` each pass `--profile work`, and the deploy workflow's commands pass no `--profile`

### Requirement: Local Infisical login is an alchemy profile
Locally, alchemy SHALL authenticate to Infisical with the login stored in the developer's alchemy profile, outside the repository: a machine identity, or on a workstation the user token of a browser login with their own account. Nothing in the repository SHALL contain the credential or the Infisical address.

#### Scenario: Profile set up
- **WHEN** a developer has added Infisical to their alchemy profile with universal auth and the self-hosted URL, and runs `bun run infra:plan`
- **THEN** alchemy mints a short-lived token from the profile and reads the project's `prod` environment from the self-hosted instance

#### Scenario: Browser login
- **WHEN** a developer has logged in with `bun run secrets:login` and runs `bun run infra:plan`
- **THEN** alchemy reads the project's `prod` environment as that developer's account, until the token expires

#### Scenario: Expired login
- **WHEN** the profile's user token has expired and the developer runs `bun run infra:plan`
- **THEN** the plan fails before contacting Infisical, naming `bun run secrets:login`

#### Scenario: Alchemy's own menu
- **WHEN** a developer runs `alchemy profile edit --add Infisical` in a repo that depends on shoemaker-alchemy
- **THEN** the menu offers a browser login beside alchemy's own methods, whether or not a stack registers Infisical's providers

#### Scenario: No profile
- **WHEN** a developer without an Infisical profile or `INFISICAL_TOKEN` runs `bun run infra:plan`
- **THEN** the plan fails before touching any resource, with a message that says how to add Infisical to the profile

### Requirement: The profile must point at the self-hosted instance
Outside CI, before any Infisical login, every generated stack SHALL check the active profile's Infisical API URL. If it differs from `INFISICAL_DOMAIN`, or either is unset, the stack SHALL fail and send nothing. The check SHALL NOT block alchemy's offline provider discovery, so `alchemy profile edit --add Infisical` keeps working.

#### Scenario: Blank API URL
- **WHEN** the profile's Infisical entry has no API URL and a developer runs `bun run infra:plan`
- **THEN** the plan fails naming the mismatch and the profile command that fixes it, and no request reaches Infisical's cloud

#### Scenario: Adding the profile
- **WHEN** a developer with no Infisical profile runs `alchemy profile edit --add Infisical`
- **THEN** the command runs to completion

### Requirement: CI logs in to Infisical with OIDC
The deploy workflow SHALL authenticate to Infisical with GitHub's OIDC token for the machine identity in `INFISICAL_IDENTITY_ID`, against the API URL in `INFISICAL_API_URL`. No Infisical client ID, client secret or token SHALL be stored in GitHub.

#### Scenario: Deploy in CI
- **WHEN** the deploy workflow deploys stage `prod`
- **THEN** alchemy exchanges the job's OIDC token for an Infisical access token and loads environment `prod`, and the job's environment carries no Infisical client secret

### Requirement: Doctor detects a Stack that bypasses Infisical
`shoemaker doctor` SHALL fail for a repo with `secrets: 'infisical'` whose app Stack declares no Infisical secret source, or whose credentials stack still copies `INFISICAL_CLIENT_ID` or `INFISICAL_CLIENT_SECRET` into GitHub.

#### Scenario: Repo from an older shoemaker
- **WHEN** doctor runs on a repo whose `alchemy.run.ts` has no `secrets` option
- **THEN** it reports a failure that names `alchemy.run.ts` and points to the changeset's migration steps

### Requirement: The config names the secrets backend
`secrets` in `shoemaker.config.ts` SHALL be `'infisical'` or `'none'`. `'infisical'` SHALL require `infra.kind: 'alchemy'`. It SHALL also require a remote state store (`cloudflare`, `aws` or `postgres`) unless the repo deploys nothing (`deploy: 'none'` without `infra.ci`), because loading, checking and setting secrets never touch state. No other secrets tool SHALL be generated: a stack's `secrets` list is where every value comes from.

#### Scenario: Infisical without alchemy
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'none' }`
- **THEN** loading it fails with a message that names `infra.kind` and suggests `deploy: 'none'`

#### Scenario: Infisical with local state
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' }`
- **THEN** loading it fails with a message that names `infra.state`, its remote values (`postgres` among them), and that local state lives on one machine

#### Scenario: A repo that only uses secrets
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'alchemy', deploy: 'none', state: 'local' }` and no `infra.ci`
- **THEN** loading it succeeds, and sync generates the stack with its Infisical `secrets`, local state and the runner scripts, and deploys no app

#### Scenario: Secrets only
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'alchemy', deploy: 'none', state: 'cloudflare' }`
- **THEN** sync generates the stack with its Infisical `secrets` and the runner scripts, and deploys no app

#### Scenario: Postgres state
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'alchemy', deploy: 'none', state: 'postgres' }`
- **THEN** loading it succeeds, and sync adds no Cloudflare or AWS provider for the state store

### Requirement: A retired secrets manager fails with migration steps
A config whose `secrets` is `'varlock'` or `'secretspec'` SHALL fail to load. The message SHALL name the field and its new values, and point to the changeset's migration steps.

#### Scenario: Repo from an older shoemaker
- **WHEN** `shoemaker sync` runs on a repo whose config says `secrets: 'varlock'`
- **THEN** it writes nothing and fails with a message naming `secrets`, `'infisical' | 'none'`, and the migration steps

### Requirement: Doctor rejects a retired secrets manager's files
`shoemaker doctor` SHALL fail while any of these remain:
- `.env.schema` or `secretspec.toml` anywhere in the repo;
- a package that depends on `varlock` or an `@varlock/*` package;
- `.envrc` running `varlock` or `secretspec`, which loads nothing once they are uninstalled;
- `flake.nix` installing `varlock` or `secretspec`;
- `.infisical.json`, the Infisical CLI's config, which holds the instance address the repo must not contain.

#### Scenario: Leftover schema
- **WHEN** doctor runs on a repo that still has `.env.schema`
- **THEN** it reports a failure naming the file and the migration steps

#### Scenario: A silent .envrc
- **WHEN** `.envrc` still runs `varlock load` after varlock was removed
- **THEN** doctor fails naming `.envrc`, and the fix points to the README's `alchemy-shell --only` line

#### Scenario: Infisical CLI config
- **WHEN** the repo has `.infisical.json`
- **THEN** doctor fails naming the file, and the fix says the address comes from `INFISICAL_DOMAIN` and the alchemy profile

### Requirement: Values live only in the backend
`shoemaker doctor` SHALL fail when a dotenv file anywhere in the repo (`.env`, `.env.local`, `.env.<name>`, `.env.<name>.local`; not `.env.example`) assigns any variable. Bun, Vite and Expo load these files themselves, so a value there bypasses the stack's list. In a repo with `secrets: 'none'`, the fix SHALL name `secrets: 'infisical'`. A stack that loads secrets SHALL NOT list a dotenv source.

#### Scenario: Token in .env.local
- **WHEN** `.env.local` sets `STRIPE_SECRET_KEY`
- **THEN** doctor fails, naming the file and the variable, and says to store it in Infisical

#### Scenario: A plain setting
- **WHEN** `apps/api/.env` sets `PORT=3000`
- **THEN** doctor fails the same way: the value belongs in Infisical or as a `Config` default in code

#### Scenario: An example file
- **WHEN** `.env.example` lists variable names with placeholder values
- **THEN** doctor does not fail on it

#### Scenario: Stack reads a dotenv file
- **WHEN** `alchemy.run.ts` lists `Alchemy.Secrets.DotEnv()` in its `secrets`
- **THEN** doctor fails, naming `alchemy.run.ts`

### Requirement: Effect code reads values through Config
`shoemaker-oxlint-config` SHALL report `process.env` read inside an Effect (`effecttsgo/process-env-in-effect` at `error`) in every host. Code outside Effect (Vite, Expo, plain scripts) MAY read `process.env`, which the runner fills. The config SHALL have no varlock option and no rule that names varlock.

#### Scenario: process.env in an Effect
- **WHEN** a host's `Effect.gen` body reads `process.env.API_KEY`
- **THEN** lint fails at that line, pointing to `Config`

#### Scenario: Generated code
- **WHEN** e2e lints every generated preset
- **THEN** no generated file reports the rule

### Requirement: A value a person holds is read once, where it is used
A value only a person holds SHALL be defined once with `Secret`, in the module or package that uses it, or in root `secrets.ts` when no package reads it. Effect code SHALL read it by yielding that definition, and several readers SHALL share the definition, not repeat the name. It SHALL be entered with `bun run secrets:set` or the Infisical UI. The generated `secrets` skill SHALL say so.

#### Scenario: Agent instructions
- **WHEN** sync writes the `secrets` skill for a repo with `secrets: 'infisical'`
- **THEN** it says to define a hand-entered value with `Secret` beside the code that reads it (a database URL in the database package, say), or in root `secrets.ts` for scripts, builds and tools, to set it with `bun run secrets:set` piping a file and never echoing a value, and to prove a stage with `bun run secrets:check`

### Requirement: A value the stack makes for a runtime it binds is bound, not published
A value a stack creates for a runtime the same stack deploys and binds (a Worker, a Lambda) SHALL reach it through the resource's bindings (the `Output` in its `env`), not through the backend. The generated `secrets` skill SHALL say so. It SHALL also say that a process the runner starts (a Bun app's `dev`, a script) is not such a runtime.

#### Scenario: Agent instructions
- **WHEN** sync writes the `secrets` skill for a repo with `secrets: 'infisical'`
- **THEN** it says to pass a stack-created value to a Worker through its `env`, and to publish it instead when a process under `bun run shell` needs it

### Requirement: A published value's name belongs to its reader
A value a stack creates for our own code outside its bindings SHALL be written to the backend by that stack with `Infisical.Secret`. The module that reads it SHALL export its `Secret` definition with `filledBy: 'stack'`. The stack SHALL take the name from that definition instead of repeating it. A root `infra/` file SHALL import it by relative path. The generated `secrets` skill SHALL say so.

#### Scenario: Agent instructions
- **WHEN** sync writes the `secrets` skill for a repo with `secrets: 'infisical'`
- **THEN** it says that the reading package exports a `Secret` with `filledBy: 'stack'`, and that the stack imports it downward and writes the value under its name with `Infisical.Secret`

#### Scenario: A renamed secret
- **WHEN** a developer renames the secret in the reading package's definition
- **THEN** the stack writes the value under the new name with no edit to the stack file, and removing the definition fails the stack's typecheck

### Requirement: A value for someone else's code keeps that reader's name
A value a stack creates for code the repo doesn't own (Alchemy's providers in CI, a GitHub Action) SHALL be written with the name that reader expects, as `infra/github.run.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to the `/ci` folder. The generated `secrets` skill SHALL say so. It SHALL also keep the rules to run local commands with `bun run shell` and never put a value in a file.

#### Scenario: Agent instructions
- **WHEN** sync writes the `secrets` skill for a repo with `secrets: 'infisical'`
- **THEN** it says such a value keeps the reader's name, and names `bun run shell --stage <stage> -- <command>` for running and no value in any file

### Requirement: Local state says what it can hold
When a repo with `secrets: 'infisical'` uses local state, the generated stack SHALL say beside its state store that local state holds nothing while the stack makes no resources, and that adding a resource means moving to a remote state store.

#### Scenario: Generated stack
- **WHEN** sync generates a repo with `secrets: 'infisical'`, `deploy: 'none'` and `state: 'local'`
- **THEN** `alchemy.run.ts` uses local state with that comment, and the repo typechecks

### Requirement: Generated repos define their secrets
When `secrets` is `infisical`, sync SHALL create a root `secrets.ts` seed. `alchemy.run.ts` SHALL export `secretDefinitions` collecting it and the shoemaker-owned definitions, with the Infisical store. With `state: 'postgres'`, `STATE_DATABASE_URL` SHALL be one of the owned definitions, so `check` covers it.

#### Scenario: A new repo
- **WHEN** sync generates a repo with `secrets: 'infisical'`
- **THEN** `bun run secrets:check --stage prod` runs, and its report lists every definition in `secrets.ts`

#### Scenario: Postgres state
- **WHEN** sync generates a repo with `secrets: 'infisical'` and `state: 'postgres'`
- **THEN** `secrets:check` reports `STATE_DATABASE_URL` missing until the backend holds it
