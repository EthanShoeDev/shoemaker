## MODIFIED Requirements

### Requirement: Infra scripts run alchemy directly
The root `infra:*` scripts SHALL invoke alchemy without wrapping it in the secrets manager's runner and without setting `APP_ENV`. The secrets manager SHALL still wrap the scripts that run app processes locally. With `infra.profile` set, every script a workstation runs (`infra:*` and `infra:github`) SHALL pass that alchemy profile, and no command CI runs SHALL name a profile.

#### Scenario: Deploy script
- **WHEN** sync generates a varlock repo with alchemy
- **THEN** `infra:deploy` runs `alchemy deploy --yes --stage prod` with no `varlock run` around it, and each app's `dev` script is still wrapped by `varlock run`

#### Scenario: A named profile
- **WHEN** a config sets `infra.profile: 'work'` with `infra.ci`
- **THEN** `infra:dev`, `infra:plan`, `infra:deploy`, `infra:destroy` and `infra:github` each end with `--profile work`, and the deploy workflow's commands pass no `--profile`
