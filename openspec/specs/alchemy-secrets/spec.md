# alchemy-secrets Specification

## Purpose

Defines where a generated repo's alchemy stacks get their `Config` values: from the repo's Infisical project, loaded by alchemy itself, locally through a guarded alchemy profile and in CI through the platform's OIDC token.

## Requirements

### Requirement: The app Stack loads its secrets from Infisical
When the repo uses alchemy and a secrets manager, the generated app Stack SHALL load its `Config` values from the Infisical project named by `infra.infisicalProject`. Stage `prod` SHALL read Infisical environment `prod`; every other stage SHALL read `dev`. A repo with no secrets manager SHALL generate a Stack that declares no secret source.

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
`infra.infisicalProject` SHALL hold the Infisical project's UUID, and every generated stack SHALL take the project from it. `shoemaker doctor` SHALL fail for an alchemy repo with a secrets manager while it is unset, and a stack run without it SHALL fail before contacting Infisical.

#### Scenario: Project unset
- **WHEN** doctor runs on an alchemy repo with varlock and no `infra.infisicalProject`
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
The root `infra:*` scripts SHALL invoke alchemy without wrapping it in the secrets manager's runner and without setting `APP_ENV`. The secrets manager SHALL still wrap the scripts that run app processes locally.

#### Scenario: Deploy script
- **WHEN** sync generates a varlock repo with alchemy
- **THEN** `infra:deploy` runs `alchemy deploy --yes --stage prod` with no `varlock run` around it, and each app's `dev` script is still wrapped by `varlock run`

### Requirement: Local Infisical login is an alchemy profile
Locally, alchemy SHALL authenticate to Infisical with a machine identity stored in the developer's alchemy profile, outside the repository. Nothing in the repository SHALL contain the credential or the Infisical address.

#### Scenario: Profile set up
- **WHEN** a developer has added Infisical to their alchemy profile with universal auth and the self-hosted URL, and runs `bun run infra:plan`
- **THEN** alchemy mints a short-lived token from the profile and reads the project's `prod` environment from the self-hosted instance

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
`shoemaker doctor` SHALL fail for an alchemy repo with a secrets manager whose app Stack declares no Infisical secret source, or whose credentials stack still copies `INFISICAL_CLIENT_ID` or `INFISICAL_CLIENT_SECRET` into GitHub.

#### Scenario: Repo from an older shoemaker
- **WHEN** doctor runs on a repo whose `alchemy.run.ts` has no `secrets` option
- **THEN** it reports a failure that names `alchemy.run.ts` and points to the changeset's migration steps
