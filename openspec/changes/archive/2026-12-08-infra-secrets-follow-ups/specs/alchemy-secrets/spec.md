# Spec Delta

## MODIFIED Requirements

### Requirement: The config names the secrets backend
`secrets` in `shoemaker.config.ts` SHALL be `'infisical'` or `'none'`. `'infisical'` SHALL require `infra.kind: 'alchemy'` with a remote state store (`cloudflare`, `aws` or `postgres`), whatever its deploy target, so nothing a stack records about secrets lives on one machine. No other secrets tool SHALL be generated: a stack's `secrets` list is where every value comes from.

#### Scenario: Infisical without alchemy
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'none' }`
- **THEN** loading it fails with a message that names `infra.kind` and suggests `deploy: 'none'` with a remote state store

#### Scenario: Infisical with local state
- **WHEN** a config sets `secrets: 'infisical'` with `infra.state: 'local'`
- **THEN** loading it fails with a message that names `infra.state` and its remote values, `postgres` among them

#### Scenario: Secrets only
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'alchemy', deploy: 'none', state: 'cloudflare' }`
- **THEN** sync generates the stack with its Infisical `secrets` and the runner scripts, and deploys no app

#### Scenario: Postgres state
- **WHEN** a config sets `secrets: 'infisical'` with `infra: { kind: 'alchemy', deploy: 'none', state: 'postgres' }`
- **THEN** loading it succeeds, and sync adds no Cloudflare or AWS provider for the state store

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

## REMOVED Requirements

### Requirement: Stacks write the secrets they create
**Reason**: Writing every created value to the backend was wrong for values the same stack's runtimes read: those are bound directly. It also never said who owns a value's name. The four requirements below replace it.
**Migration**: None in code. The generated AGENTS.md secrets region is rewritten by sync.

## ADDED Requirements

### Requirement: A value a person holds is read once, where it is used
A value only a person holds is entered in the backend by hand. It SHALL be read with Effect `Config`, by name, once, in the module or layer that uses it, and passed on as a typed value. Several readers SHALL share that module, not repeat the name. The generated AGENTS.md SHALL say so.

#### Scenario: Agent instructions
- **WHEN** sync generates AGENTS.md for a repo with `secrets: 'infisical'`
- **THEN** its secrets region says to read a hand-entered value once with `Config` in the layer that uses it (a database URL in the database package, say) and to enter it in the Infisical UI

### Requirement: A value the stack makes for a runtime it binds is bound, not published
A value a stack creates for a runtime the same stack deploys and binds (a Worker, a Lambda) SHALL reach it through the resource's bindings (the `Output` in its `env`), not through the backend. The generated AGENTS.md SHALL say so. It SHALL also say that a process the runner starts (a Bun app's `dev`, a script) is not such a runtime.

#### Scenario: Agent instructions
- **WHEN** sync generates AGENTS.md for a repo with `secrets: 'infisical'`
- **THEN** its secrets region says to pass a stack-created value to a Worker through its `env`, and to publish it instead when a process under `bun run shell` needs it

### Requirement: A published value's name belongs to its reader
A value a stack creates for our own code outside its bindings SHALL be written to the backend by that stack with `Infisical.Secret`. The module that reads it SHALL export the name and its `Config`. The stack SHALL import the name from there instead of repeating it. A root `infra/` file SHALL import it by relative path. The generated AGENTS.md SHALL say so.

#### Scenario: Agent instructions
- **WHEN** sync generates AGENTS.md for a repo with `secrets: 'infisical'`
- **THEN** its secrets region says that the reading package exports the name and `Config`, and that the stack imports the name downward when it writes the value with `Infisical.Secret`

#### Scenario: A renamed secret
- **WHEN** a developer renames the exported name constant in the reading package
- **THEN** the stack writes the value under the new name with no edit to the stack file, and removing the constant fails the stack's typecheck

### Requirement: A value for someone else's code keeps that reader's name
A value a stack creates for code the repo doesn't own (Alchemy's providers in CI, a GitHub Action) SHALL be written with the name that reader expects, as `infra/github.ts` writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to the `/ci` folder. The generated AGENTS.md SHALL say so. It SHALL also keep the rules to run local commands with `bun run shell` and never put a value in a file.

#### Scenario: Agent instructions
- **WHEN** sync generates AGENTS.md for a repo with `secrets: 'infisical'`
- **THEN** its secrets region says such a value keeps the reader's name, and names `bun run shell --stage <stage> -- <command>` for running and no value in any file
