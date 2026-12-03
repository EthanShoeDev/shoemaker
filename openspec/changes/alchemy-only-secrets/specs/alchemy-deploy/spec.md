## MODIFIED Requirements

### Requirement: Credentials stack for Cloudflare
With `infra.ci` and deploy target `cloudflare`, sync SHALL write a starter `stacks/github.ts`. It mints an account API token scoped to the permission groups alchemy's CI guide lists. With a secrets manager, it declares the Infisical project's `prod` folder `/ci` and writes the token and the account ID into it as `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Without one, it writes them as Actions secrets of the same names.

#### Scenario: Cloudflare credentials stack
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'infisical'`
- **THEN** `stacks/github.ts` declares the token and the `/ci` folder, writes both values into that folder in Infisical `prod`, declares no Cloudflare Actions secret, and the repo typechecks

#### Scenario: A hand-made project
- **WHEN** `infra.infisicalProject` is a project UUID
- **THEN** `stacks/github.ts` creates no project but still declares the `/ci` folder in it

#### Scenario: No secrets manager
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and `secrets: 'none'`
- **THEN** `stacks/github.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets on the configured repository

### Requirement: Deploy jobs request an OIDC token
When the repo sets `secrets: 'infisical'`, every deploy and cleanup job SHALL have `id-token: write`, whatever the cloud.

#### Scenario: Cloudflare deploy job
- **WHEN** sync generates the deploy workflow for a Cloudflare repo with `secrets: 'infisical'`
- **THEN** the deploy and cleanup jobs' permissions include `id-token: write`
