# Spec Delta

## MODIFIED Requirements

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

### Requirement: A value a person holds is read once, where it is used
A value only a person holds SHALL be defined once with `Secret`, in the module or package that uses it, or in root `secrets.ts` when no package reads it. Effect code SHALL read it by yielding that definition, and several readers SHALL share the definition, not repeat the name. It SHALL be entered with `bun run secrets:set` or the Infisical UI. The generated AGENTS.md SHALL say so.

#### Scenario: Agent instructions
- **WHEN** sync generates AGENTS.md for a repo with `secrets: 'infisical'`
- **THEN** its secrets region says to define a hand-entered value with `Secret` beside the code that reads it (a database URL in the database package, say), or in root `secrets.ts` for scripts, builds and tools, to set it with `bun run secrets:set` piping a file and never echoing a value, and to prove a stage with `bun run secrets:check`

### Requirement: A published value's name belongs to its reader
A value a stack creates for our own code outside its bindings SHALL be written to the backend by that stack with `Infisical.Secret`. The module that reads it SHALL export its `Secret` definition with `filledBy: 'stack'`. The stack SHALL take the name from that definition instead of repeating it. A root `infra/` file SHALL import it by relative path. The generated AGENTS.md SHALL say so.

#### Scenario: Agent instructions
- **WHEN** sync generates AGENTS.md for a repo with `secrets: 'infisical'`
- **THEN** its secrets region says that the reading package exports a `Secret` with `filledBy: 'stack'`, and that the stack imports it downward and writes the value under its name with `Infisical.Secret`

#### Scenario: A renamed secret
- **WHEN** a developer renames the secret in the reading package's definition
- **THEN** the stack writes the value under the new name with no edit to the stack file, and removing the definition fails the stack's typecheck

## ADDED Requirements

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
