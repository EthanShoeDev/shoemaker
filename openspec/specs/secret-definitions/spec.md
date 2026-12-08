# secret-definitions Specification

## Purpose

Lets a repo define each secret it reads once, in TypeScript, with a description and validation, then prove for a stage that every one exists and set a value a person holds, without a separate schema format or tool.

## Requirements

### Requirement: A secret is defined once as a Config
`shoemaker-alchemy/secrets` SHALL define a secret from its name, a description, an optional Effect Schema, the stages that need it, and who fills it (`person` by default, or `stack`). The definition SHALL be an Effect `Config`: Effect code reads it by yielding it. The module SHALL depend on nothing but `effect`, so Worker bundles can import it.

#### Scenario: Reading in Effect code
- **WHEN** a script yields a definition of `MAC_SIGNING_P12_BASE64` while the value is loaded
- **THEN** it receives the value, redacted for a redacted definition

#### Scenario: A Worker imports a definition
- **WHEN** a Cloudflare Worker's code imports a definition from `shoemaker-alchemy/secrets`
- **THEN** the Worker bundles without any Alchemy, Infisical or Node-only module

### Requirement: Values are non-empty unless the definition says otherwise
A definition SHALL reject an empty value unless its schema accepts one. Its schema SHALL apply identically when code reads the value and when the value is checked or set.

#### Scenario: An empty row in the backend
- **WHEN** the backend holds `SENTRY_AUTH_TOKEN` with an empty value and code yields its definition
- **THEN** the read fails naming `SENTRY_AUTH_TOKEN`, as a missing value would

#### Scenario: A format rule
- **WHEN** a definition's schema requires a URL and the stored value is not one
- **THEN** reading, checking and setting all reject it

### Requirement: The stack entrypoint collects the definitions
The stack entrypoint MAY export `secretDefinitions`, built from the modules that define secrets and the store that `set` writes to. Definitions SHALL live with the code that reads them: a package defines what it reads, and a root `secrets.ts` defines values read outside any package. Two definitions of one name SHALL fail collection.

#### Scenario: A repo whose readers are scripts and builds
- **WHEN** a repo defines its values in root `secrets.ts` and `alchemy.run.ts` exports `secretDefinitions` from it
- **THEN** `check` and `set` know every value the repo defines

#### Scenario: A duplicated name
- **WHEN** two collected modules both define `DATABASE_URL`
- **THEN** `check` fails naming `DATABASE_URL` and both definitions, before loading anything

### Requirement: check proves a stage's values exist
`alchemy-shell check --stage <stage>` SHALL load the stage's values from the stack's secret sources and report each definition that applies to the stage as present, missing, empty or invalid, with its description. It SHALL exit non-zero when any required definition fails; a missing optional one SHALL be reported as unset without failing. Stages a definition excludes SHALL be skipped. It SHALL NOT touch the state store.

#### Scenario: A missing certificate
- **WHEN** `check --stage prod` runs and the backend's `prod` environment has no `MAC_SIGNING_P12_BASE64`
- **THEN** the report names `MAC_SIGNING_P12_BASE64` as missing with its description, and the command exits non-zero

#### Scenario: A prod-only value in dev
- **WHEN** `check --stage dev_alice` runs and `MAC_SIGNING_P12_BASE64` is defined for stage `prod` only
- **THEN** it is not reported as missing

#### Scenario: An optional value
- **WHEN** `DISCORD_WEBHOOK_URL` is defined as optional and the stage has no value for it
- **THEN** `check` reports it unset and still exits zero when every required definition passes

#### Scenario: A value the stack fills
- **WHEN** a definition has `filledBy: 'stack'` and the stack has not yet deployed
- **THEN** `check` reports it missing and says the stack fills it

### Requirement: check proves the backend, not the shell
A value exported in the shell SHALL NOT satisfy `check` unless the stack's `secrets` list names the shell as a source, so a local override cannot hide a value the backend lacks.

#### Scenario: A local override
- **WHEN** `SENTRY_AUTH_TOKEN` is exported in the shell and missing in the backend's `prod` environment
- **THEN** `check --stage prod` reports it missing

### Requirement: check never prints a value
`check` SHALL NOT print any value, and SHALL NOT print a schema error message that could contain the value. An invalid value SHALL be reported by name, description and the rule it breaks.

#### Scenario: An invalid URL
- **WHEN** `DATABASE_URL` holds a value its URL schema rejects
- **THEN** the report says `DATABASE_URL` is invalid and names the expected format, and no part of the value appears in the output

### Requirement: check notes values no definition names
`check` SHALL list, without failing, the names the stage loaded from the backend that no definition names. Values from the shell's own environment SHALL NOT be listed.

#### Scenario: A key only CI reads
- **WHEN** the backend holds `CLOUDFLARE_API_TOKEN` for a GitHub Action and no definition names it
- **THEN** `check` lists it as undefined and still exits zero when every definition passes

### Requirement: set writes a value a person holds
`alchemy-shell set <NAME> --stage <stage>` SHALL write one value to the store `secretDefinitions` names, for that stage. It SHALL take the value from standard input, or from a prompt that does not echo when standard input is a terminal. It SHALL log the project, environment and name it wrote, never the value, and SHALL set the backend's comment to the definition's description.

#### Scenario: Piping a certificate
- **WHEN** `base64 -i cert.p12 | bun run secrets:set MAC_SIGNING_P12_BASE64 --stage prod` runs
- **THEN** the value is written to the backend's `prod` environment with the definition's description as its comment, and the output names the project and environment but not the value

#### Scenario: Typing a token
- **WHEN** `bun run secrets:set SENTRY_AUTH_TOKEN` runs in a terminal
- **THEN** it prompts without echoing what is typed

#### Scenario: No input
- **WHEN** standard input is not a terminal and is empty
- **THEN** `set` fails at once, saying no value was given, and writes nothing

### Requirement: set trims one trailing newline
`set` SHALL remove one trailing `\n` or `\r\n` from the value unless `--raw` is passed.

#### Scenario: A file ending in a newline
- **WHEN** a token file ending in `\n` is piped to `set`
- **THEN** the stored value has no trailing newline

#### Scenario: A value that needs its newline
- **WHEN** a PEM key ending in `\n` is piped to `set --raw`
- **THEN** the stored value keeps it

### Requirement: set refuses what it should not write
`set` SHALL refuse, writing nothing, when:
- the name has no definition;
- the definition is `filledBy: 'stack'`;
- the definition's stages exclude the stage;
- the value fails the definition's schema;
- the backend already holds a value and `--replace` is not passed.

#### Scenario: A prod-only value without --stage
- **WHEN** `set MAC_SIGNING_P12_BASE64` runs at the default stage `dev_alice`
- **THEN** it fails naming the stages the definition lists, and writes nothing

#### Scenario: A stack-filled value
- **WHEN** `set BOARD_TOKEN` runs and its definition says the stack fills it
- **THEN** it fails saying the stack writes `BOARD_TOKEN`

#### Scenario: Overwriting
- **WHEN** `set SENTRY_AUTH_TOKEN --stage prod` runs while `prod` already holds a value
- **THEN** it fails pointing to `--replace`, and with `--replace` it writes

### Requirement: set writes where the stack reads
`set` SHALL resolve the project and environment for a stage the same way the stack's `secrets` do, and SHALL pass the same host guard before any login. It SHALL NOT touch the state store.

#### Scenario: Stage mapping
- **WHEN** `set SENTRY_AUTH_TOKEN --stage pr-42` runs
- **THEN** the value is written to the environment a deploy of `pr-42` reads (`dev`)

#### Scenario: Profile pointing elsewhere
- **WHEN** the profile's Infisical API URL is not `INFISICAL_DOMAIN`
- **THEN** `set` fails with the guard's message and sends nothing
