# secrets-shell Specification

## Purpose

Runs any local command with the secrets a repo's alchemy stack declares for a chosen stage, so deploys, local app processes and one-off commands all get their values from the one `secrets` list.

## Requirements

### Requirement: The runner starts a command with the stack's secrets
`alchemy-shell [flags] -- <command...>` SHALL load the values that the `secrets` of the stack in the entrypoint declare for the selected stage. It SHALL then start the command with those values added to its environment.

#### Scenario: A one-off command against prod
- **WHEN** a developer runs `bun run shell --stage prod -- bun scripts/backfill.ts` in a repo whose stack reads Infisical
- **THEN** the script starts with every value of Infisical environment `prod` in its environment

#### Scenario: A non-prod stage
- **WHEN** the runner is given `--stage pr-42`
- **THEN** the command gets Infisical environment `dev`, as a deploy of `pr-42` would

### Requirement: The runner takes Alchemy's flags
The runner SHALL take Alchemy's own `--stage`, `--profile` and `--config` (`-c`) flags with Alchemy's defaults: the stage is `$ALCHEMY_STAGE` or `dev_$USER`, the profile is `$ALCHEMY_PROFILE` or `default`, and the entrypoint is `alchemy.run.ts` in the current directory. A missing entrypoint SHALL fail before anything loads.

#### Scenario: Defaults
- **WHEN** `alchemy-shell -- env` runs with no flags and no `ALCHEMY_STAGE`
- **THEN** it loads the secrets of `./alchemy.run.ts` for stage `dev_$USER` with the default profile

#### Scenario: From an app folder
- **WHEN** an app's script runs `alchemy-shell --config ../../alchemy.run.ts -- bun --watch src/bin.ts`
- **THEN** the repo's root stack is used

#### Scenario: No entrypoint
- **WHEN** the runner starts in a folder with no `alchemy.run.ts` and no `--config`
- **THEN** it exits non-zero, names the missing file and `--config`, and starts nothing

### Requirement: The stack's list decides precedence
The runner SHALL merge values in the order of the stack's `secrets` list, later entries winning, with the shell's environment where the list places it (last when unlisted). It SHALL read no source the list does not name.

#### Scenario: A shell override wins
- **WHEN** `DATABASE_URL` is exported in the shell and the stack's list does not place the shell itself
- **THEN** the command sees the shell's `DATABASE_URL`, not Infisical's

#### Scenario: A stray .env is ignored
- **WHEN** a `.env` file sets `API_KEY` and the stack's list has no dotenv source
- **THEN** the command's `API_KEY` comes from Infisical, not the file

### Requirement: The command learns its stage
The runner SHALL set `ALCHEMY_STAGE` in the command's environment to the stage it loaded. Under `--only` it SHALL NOT: the command gets the shell's environment and the named values, and nothing else from the runner.

#### Scenario: A nested alchemy command
- **WHEN** `alchemy-shell --stage prod -- <command>` runs a command that reads `ALCHEMY_STAGE`
- **THEN** it reads `prod`

#### Scenario: A selection leaves the stage out
- **WHEN** `alchemy-shell --stage prod --only BOARD_TOKEN -- env` runs with no `ALCHEMY_STAGE` in the shell
- **THEN** the command's environment has `BOARD_TOKEN` and no `ALCHEMY_STAGE`

### Requirement: The runner never touches infrastructure
The runner SHALL NOT plan, deploy or destroy anything, and SHALL NOT read or write the stack's state store. It SHALL need no credentials beyond what the stack's secret sources need.

#### Scenario: No state store credentials
- **WHEN** a stack's state lives in Cloudflare and the profile has only an Infisical login
- **THEN** the runner still loads the secrets and starts the command, and no state store is created or contacted

### Requirement: The runner never prints a value
The runner SHALL NOT write any secret value to its output, its logs or its errors. With `--log-level debug` it SHALL log the names it loaded, as Alchemy's own providers do.

#### Scenario: Debug logging
- **WHEN** the runner runs with `--log-level debug`
- **THEN** its output lists the loaded variable names and contains none of their values

### Requirement: The runner masks values in captured output
When the command's standard output or error is not a terminal, the runner SHALL replace every loaded value of 8 or more characters with `<redacted>` in that stream. Values from the shell's own environment are left alone. A stream that is a terminal SHALL be passed through untouched, so interactive programs keep working.

#### Scenario: An agent runs a script
- **WHEN** a script run with `bun run shell -- bun scripts/print.ts` prints `DATABASE_URL`'s value and its output is piped
- **THEN** the captured output shows `<redacted>` where the value was

#### Scenario: A value split across writes
- **WHEN** the command writes a value in two separate chunks to a piped stream
- **THEN** the output still shows `<redacted>` and none of the value

#### Scenario: An interactive session
- **WHEN** `bun run shell --stage prod -- psql` runs in a terminal
- **THEN** psql gets the terminal as its standard input and output, unmasked

### Requirement: The runner's environment reaches it inside the task runner
When sync generates turbo, its pass-through environment SHALL include what the runner and Alchemy's login read (`HOME`, `USER`, `ALCHEMY_*`, `INFISICAL_*`), so a runner-wrapped script started by turbo finds the profile and the default stage.

#### Scenario: Dev through turbo
- **WHEN** `bun run dev` starts an `effect-api` app's `dev` through turbo, with `INFISICAL_DOMAIN` exported
- **THEN** the runner inside the task sees `INFISICAL_DOMAIN`, `HOME` and `USER` and loads the same values as `bun run shell` would

### Requirement: A failing source stops the command
When any secret source fails (a refused login, an unset project, a host mismatch), the runner SHALL exit non-zero with that source's message and SHALL NOT start the command.

#### Scenario: Profile points at the wrong host
- **WHEN** the profile's Infisical API URL is not `INFISICAL_DOMAIN`
- **THEN** the runner prints the guard's message, exits non-zero, and the command never runs

### Requirement: The runner stands in for the command
The command SHALL inherit the runner's standard input, output and error, and run in the runner's process group and session, so it keeps the controlling terminal. The runner SHALL forward SIGTERM and SIGHUP to it, and SIGINT when not attached to a terminal. It SHALL exit with the command's exit code.

#### Scenario: Ctrl+C
- **WHEN** a developer presses Ctrl+C while a dev server runs under the runner in a terminal
- **THEN** the server receives exactly one interrupt, shuts down, and the runner exits with the server's code

#### Scenario: A terminal prompt
- **WHEN** a command under the runner opens `/dev/tty` to prompt for a password
- **THEN** the prompt appears on the developer's terminal

#### Scenario: Signalled without a terminal
- **WHEN** a supervisor sends SIGINT or SIGTERM to the runner alone, with no terminal attached
- **THEN** the command receives that signal

#### Scenario: A failing command
- **WHEN** the command exits with code 3
- **THEN** the runner exits with code 3

### Requirement: The runner names shell overrides
When the shell's environment replaces a value a secrets source loaded, the runner SHALL log the replaced names at info, never their values. It SHALL pass its resolved profile to the command as `ALCHEMY_PROFILE`.

#### Scenario: A local value against prod
- **WHEN** `DATABASE_URL` is exported in the shell and `bun run shell --stage prod -- <command>` runs
- **THEN** the runner logs that the shell overrides `DATABASE_URL` for stage `prod`, without either value

#### Scenario: A nested alchemy command
- **WHEN** `alchemy-shell --profile work -- <command>` runs a command that reads `ALCHEMY_PROFILE`
- **THEN** it reads `work`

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
- add root `secrets:login`, `secrets:check` and `secrets:set` scripts that run its `login`, `check` and `set`;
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

### Requirement: login stores a browser login in the profile
`alchemy-shell login` SHALL log in to the Infisical at `INFISICAL_DOMAIN` in the browser and store the user token in the alchemy profile, without loading the stack's secrets or printing the token. It SHALL accept a token only from the instance's own origin or pasted by the user. It SHALL fail before opening the browser when `INFISICAL_DOMAIN` is unset, or when the profile holds a machine identity's login and `--replace` is not passed.

#### Scenario: First login
- **WHEN** a developer runs `bun run secrets:login` and logs in to the page it opens
- **THEN** the profile holds their user token and the instance's URL, and the command names their account and the token's expiry

#### Scenario: A machine identity in the profile
- **WHEN** the profile logs in to Infisical with a machine identity and `bun run secrets:login` runs
- **THEN** it fails naming `--replace`, and the profile is unchanged

#### Scenario: Another page
- **WHEN** a page from another origin sends a token to the login's port
- **THEN** it is refused and the login keeps waiting

### Requirement: --only passes just the named values
`alchemy-shell --only NAME,... -- <command>` SHALL start the command with the shell's environment plus only the named values. Each value SHALL be the one an unfiltered run would pass for that name, shell overrides included. A name the stage did not load, or a list that names nothing, SHALL fail before the command starts, naming the problem and the stage. Masking SHALL cover the named values.

#### Scenario: Two values for a direnv dump
- **WHEN** `alchemy-shell --stage prod --only BOARD_URL,BOARD_TOKEN -- direnv dump` runs and the stage loads ten values
- **THEN** the dump holds the shell's own environment, `PATH` included, plus `BOARD_URL` and `BOARD_TOKEN`, and none of the other eight

#### Scenario: An empty list
- **WHEN** `alchemy-shell --only "" -- true` or `--only " , "` runs
- **THEN** the runner exits non-zero saying `--only` names no value, and the command never starts

#### Scenario: A misspelled name
- **WHEN** `alchemy-shell --only BORD_TOKEN -- true` runs and the stage loaded no `BORD_TOKEN`
- **THEN** the runner exits non-zero naming `BORD_TOKEN` and the stage, and the command never starts

### Requirement: --timeout bounds the load
`alchemy-shell --timeout <duration> -- <command>` SHALL fail when loading the stage's values takes longer than the duration. It SHALL exit non-zero, name the timeout, and not start the command. The command's own run time SHALL NOT count, and without the flag the load SHALL NOT time out.

#### Scenario: Unreachable backend
- **WHEN** `alchemy-shell --timeout 5s -- direnv dump` runs while the secrets backend does not answer
- **THEN** the runner exits non-zero after about five seconds naming the timeout, and starts nothing

#### Scenario: A long command
- **WHEN** `alchemy-shell --timeout 5s -- bun --watch src/bin.ts` loads its values in one second
- **THEN** the command keeps running past five seconds

### Requirement: The runner shows that the stage loaded
The runner SHALL log, at info, how many values it loaded for the stage, never their names or values at that level. A repo can then confirm its login reaches the backend without touching infrastructure.

#### Scenario: Checking a fresh login
- **WHEN** a developer runs `bun run shell --stage prod -- true` after setting up their alchemy profile
- **THEN** the runner logs `Loaded N values for stage prod`, with N above zero when the backend has values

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
