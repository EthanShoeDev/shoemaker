# stack-secrets Specification

## Purpose

Lets Effect code read a chosen stage's secrets in its own process, from the same `secrets` list deploys use, with no wrapper process and nothing written to `process.env`. One stage or several can be read in one program, and the values it needs are checked before any work starts.

## Requirements

### Requirement: A program reads a chosen stage's secrets in-process
`shoemaker-alchemy/stack-secrets` SHALL provide a layer that, given a stage, makes every `Config` read in the program (including yielded `Secret` definitions) answer from that stage's values, built from the stack entrypoint's `secrets` list. It SHALL write nothing to `process.env` and start no child process.

#### Scenario: A release script reads prod
- **WHEN** a script run directly with `bun` yields `PackageRegistryToken` under the layer for stage `prod`
- **THEN** it receives prod's value, redacted, and `process.env.PACKAGE_REGISTRY_TOKEN` stays unset

#### Scenario: A plain Config read
- **WHEN** code under the layer reads `Config.Redacted('DATABASE_URL')` with no definition
- **THEN** it receives the stage's value, as it would during a deploy of that stage

#### Scenario: A value the stage lacks
- **WHEN** code under the layer reads a name the stage's sources don't hold
- **THEN** the read fails with a `ConfigError` naming it

### Requirement: Stage values match a deploy of that stage
The values SHALL be those a deploy of that stage reads from its sources: the entrypoint's `secrets` list resolved for the stage, every entry applied in list order with later entries winning, and each entry seeing the values assembled before it. The stack's state, resources and resource providers SHALL NOT be built or opened.

#### Scenario: Later entries win
- **WHEN** the list holds a shared folder and then a stage folder that both define `API_URL`
- **THEN** the program reads the stage folder's value

#### Scenario: State is never opened
- **WHEN** a stack's state store is unreachable
- **THEN** its secrets still load

### Requirement: Stage reads ignore the shell's environment
A stage's values SHALL never come from the process environment. A `Secrets.ProcessEnv` entry in the list SHALL be skipped, and no implicit shell entry SHALL be added. Credentials a secrets provider reads to log in (such as `INFISICAL_TOKEN` or OIDC variables) SHALL still come from the process environment.

#### Scenario: A loaded dev shell
- **WHEN** the shell exports dev's `DATABASE_URL` and a script reads `DATABASE_URL` under the layer for stage `prod`
- **THEN** it receives prod's value

#### Scenario: A name only the shell has
- **WHEN** only the shell exports `LOCAL_ONLY` and code under the layer reads it
- **THEN** the read fails as missing

#### Scenario: CI login
- **WHEN** a CI job exports `INFISICAL_IDENTITY_ID` and its platform OIDC token, and runs a script with the layer for stage `prod`
- **THEN** the provider logs in with them and the script reads prod's values

### Requirement: Required values are checked before the program starts
The layer SHALL accept definitions the program requires. When it builds, it SHALL check every one against the stage's values and fail if any is missing, empty or invalid. The failure SHALL list every failing definition at once, with its name, status and description, and SHALL NOT contain a value. A definition's `stages` SHALL NOT exempt it when the program requires it.

#### Scenario: Two values missing before a long build
- **WHEN** a release script requires `MAC_SIGNING_P12_BASE64` and `PACKAGE_REGISTRY_TOKEN`, and stage `prod` holds neither
- **THEN** the program fails before its first step, naming both with their descriptions

#### Scenario: An invalid value never prints
- **WHEN** a required definition's schema rejects the stored value
- **THEN** the failure states the rule it breaks with the value replaced by `<redacted>`

#### Scenario: An optional value is absent
- **WHEN** a program requires a definition wrapped in `Secret.optional` and the stage lacks it
- **THEN** the check passes and reading it yields `Option.none()`

### Requirement: A program reads several stages, each loaded once
`shoemaker-alchemy/stack-secrets` SHALL provide a loader and a combinator that runs an effect against a named stage. Each stage SHALL be loaded at most once per loader, however many reads use it. The combinator SHALL accept required definitions and check them, as the layer does, before running the effect.

#### Scenario: Copying prod's database to staging
- **WHEN** a script reads `DatabaseUrl` through the combinator for `prod` and again for `staging`
- **THEN** it receives each stage's own value

#### Scenario: Repeated reads
- **WHEN** a script reads five values through the combinator for `prod`
- **THEN** prod's sources are loaded once

### Requirement: The stage is explicit and validated
The layer and the combinator SHALL require a stage name and SHALL NOT default it from `$ALCHEMY_STAGE` or the user name. A name that fails Alchemy's stage pattern SHALL fail before anything loads.

#### Scenario: An invalid stage
- **WHEN** a script asks for stage `Prod Env`
- **THEN** it fails naming the stage and the pattern, without importing the entrypoint

### Requirement: The profile follows the repo's configuration
The alchemy profile that secrets providers log in with SHALL be chosen in this order: an explicit `profile` option, then the entrypoint's `alchemyProfile` export, then `$ALCHEMY_PROFILE`, then Alchemy's default. No loaded value SHALL change it.

#### Scenario: A repo configured with a personal profile
- **WHEN** `infra.profile` is `personal`, the entrypoint re-exports `alchemyProfile`, and a script runs with no `ALCHEMY_PROFILE` in the shell
- **THEN** providers log in with profile `personal`

#### Scenario: An explicit option
- **WHEN** a script passes `profile: 'ci'`
- **THEN** providers log in with profile `ci`, whatever the entrypoint exports

### Requirement: The entrypoint is found as Alchemy finds it
By default the entrypoint SHALL be `alchemy.run.ts`, resolved against the current directory, as Alchemy's `--config` default is. An `entrypoint` option SHALL accept another path. A missing entrypoint SHALL fail naming the path it tried. The entrypoint module SHALL be evaluated at most once per loader.

#### Scenario: A script run from a subdirectory
- **WHEN** a script passes `entrypoint` as the absolute path of the repo's `alchemy.run.ts` and runs from `tools/`
- **THEN** it loads that stack's secrets

#### Scenario: No entrypoint
- **WHEN** a script runs from a directory without `alchemy.run.ts` and passes no `entrypoint`
- **THEN** it fails naming the path it tried

### Requirement: Loading failures are named
A secrets provider's failure while loading a stage (rejected credentials, an unreachable backend, a guard's refusal) SHALL fail the program with an error naming the stage and carrying the provider's message, and SHALL NOT contain any value.

#### Scenario: Rejected credentials
- **WHEN** Infisical rejects the profile's login while a script loads stage `prod`
- **THEN** the script fails naming stage `prod` with Infisical's message

### Requirement: Generated repos export the profile from the entrypoint
For a repo with Alchemy infra, the generated `infra/profile.ts` SHALL export `alchemyProfile`, set to `infra.profile` or `undefined`. With `secrets: 'infisical'`, the `alchemy.run.ts` seed SHALL re-export it.

#### Scenario: A new repo with a profile
- **WHEN** `shoemaker init` generates a repo with `infra.profile: 'personal'` and `secrets: 'infisical'`
- **THEN** `infra/profile.ts` exports `alchemyProfile = 'personal'` and `alchemy.run.ts` re-exports it

#### Scenario: The profile is set later
- **WHEN** an existing repo adds `infra.profile` and runs `shoemaker sync`
- **THEN** the owned `infra/profile.ts` changes and the seed's re-export picks the new value up unchanged

### Requirement: Agents are told how Effect scripts read secrets
The generated AGENTS.md secrets region SHALL say that Effect scripts read a stage's secrets with the stack-secrets layer and list the definitions they require, and that `bun run shell` is for commands outside Effect.

#### Scenario: An agent writes a release script
- **WHEN** an agent in a generated repo writes an Effect script that needs prod's signing values
- **THEN** AGENTS.md has told it to provide the stack-secrets layer for `prod` with those definitions required, not to wrap the script in `bun run shell`
