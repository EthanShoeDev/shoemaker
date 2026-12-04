## ADDED Requirements

### Requirement: The deploy token covers custom domains
When the Cloudflare credentials stack is generated and some app binds a `domain`, the token it mints SHALL also grant Zone Read, Workers Routes Write and DNS Write on the account's zones, nested under the account's resource. Without a bound domain it SHALL grant nothing on zones.

#### Scenario: An app with a custom domain
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and an Effect UI or Foldkit app with `domain: 'sample.dev'`
- **THEN** the token in `stacks/github.ts` has a second policy granting Zone Read, Workers Routes Write and DNS Write on `com.cloudflare.api.account.zone.*`, nested under the account's resource, and the repo typechecks

#### Scenario: No custom domain
- **WHEN** sync generates a Cloudflare repo with `infra.ci` and no app sets `domain`
- **THEN** the token has only the account policy and grants nothing on zones

### Requirement: The credentials stack states the Cloudflare login it needs
The Cloudflare `stacks/github.ts` and README SHALL say that the profile running `infra:github` needs either Cloudflare OAuth with the "Account API Token Provisioning" scope (All Scopes, or Custom with it ticked) or an API token with API Tokens Write. They SHALL name the command that re-authorizes the profile, and SHALL NOT claim OAuth cannot mint tokens.

#### Scenario: A profile on Basic OAuth scopes
- **WHEN** a developer reads the generated `stacks/github.ts` after `infra:github` fails with "Unauthorized to access requested resource" on `AccountApiToken`
- **THEN** its header comment names the missing scope and `bunx alchemy profile edit --reconfigure Cloudflare` as the fix

### Requirement: The deploy token's permission groups are explained
The Cloudflare `stacks/github.ts` SHALL say which of the token's permission groups a generated Worker site needs and which only serve resources the repo adds by hand, so a developer can trim the token without failing a deploy.

#### Scenario: Trimming the token
- **WHEN** a developer reads the token's policy in `stacks/github.ts`
- **THEN** a comment marks Workers Scripts, Account Settings, Secrets Store and Workers Tail as needed by every deploy, and KV, R2, D1, Queues and Pages as needed only by resources of those kinds
