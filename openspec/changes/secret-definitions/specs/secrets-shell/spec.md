# Spec Delta

## MODIFIED Requirements

### Requirement: The stack is the runner's only configuration
The runner SHALL read no configuration file of its own: what it loads comes only from the stack's `secrets` and the Alchemy profile, and what it checks and writes only from the entrypoint's `secretDefinitions`. Changing a stack's backend SHALL need no change to any script that calls the runner.

#### Scenario: Switching backends
- **WHEN** a stack's `secrets` swaps `Infisical.Secrets(...)` for another provider
- **THEN** `bun run shell` and every generated `dev` script load from the new provider unchanged

#### Scenario: No definitions
- **WHEN** the entrypoint exports no `secretDefinitions`
- **THEN** the runner loads and starts commands as before, and `check` and `set` fail saying the entrypoint defines no secrets

### Requirement: Generated repos call the runner
When `secrets` is `infisical`, sync SHALL:
- add a root `shell` script that runs the runner;
- add root `secrets:check` and `secrets:set` scripts that run its `check` and `set`;
- wrap in it every script that starts an app process locally: each Bun `effect-api` app's `dev`, a non-Cloudflare `tanstack-start` app's `dev`, and `apk:<app>` at stage `prod`.

With `infra.profile` set, each of these SHALL pass that profile.

#### Scenario: Root script
- **WHEN** sync generates a repo with `secrets: 'infisical'`
- **THEN** `bun run shell --stage prod -- <command>` runs `<command>` under the runner, and shoemaker-alchemy is a root devDependency

#### Scenario: Secrets scripts
- **WHEN** sync generates a repo with `secrets: 'infisical'` and `infra.profile: 'work'`
- **THEN** `bun run secrets:check --stage prod` and `bun run secrets:set NAME --stage prod` run the runner's `check` and `set` with `--profile work`

#### Scenario: App dev script
- **WHEN** sync generates a Bun `effect-api` app `api` with `secrets: 'infisical'`
- **THEN** its `dev` script runs `bun --watch src/bin.ts` under the runner, pointed at the root `alchemy.run.ts`

#### Scenario: No secrets
- **WHEN** sync generates a repo with `secrets: 'none'`
- **THEN** no script calls the runner and shoemaker-alchemy is not added for it

## ADDED Requirements

### Requirement: The runner checks definitions before starting a command
When the entrypoint exports `secretDefinitions`, the runner SHALL check every definition that applies to the stage before starting the command, as `check` does. If any fails, it SHALL report all failures together and not start the command. `--no-check` SHALL skip the check.

#### Scenario: A missing value
- **WHEN** `bun run shell --stage prod -- pwsh ./sign.ps1` runs and `MAC_SIGNING_P12_BASE64` is missing in `prod`
- **THEN** the runner names it with its description, exits non-zero, and the script never starts

#### Scenario: Bootstrapping
- **WHEN** a stack-filled definition is missing before the first deploy and the developer runs `bun run shell --no-check -- <command>`
- **THEN** the command starts with whatever loaded

### Requirement: --only checks just the named values
Under `--only`, the runner SHALL check only the definitions whose names `--only` lists. Names `--only` lists without a definition SHALL still pass if the stage loaded them.

#### Scenario: A direnv shell on a machine without signing
- **WHEN** `alchemy-shell --stage prod --only SENTRY_AUTH_TOKEN -- direnv dump` runs and `MAC_SIGNING_P12_BASE64` is missing in `prod`
- **THEN** the dump succeeds with `SENTRY_AUTH_TOKEN`

#### Scenario: An empty selected value
- **WHEN** `--only SENTRY_AUTH_TOKEN` runs and the backend holds it empty
- **THEN** the runner fails naming `SENTRY_AUTH_TOKEN` as empty and the command never starts
