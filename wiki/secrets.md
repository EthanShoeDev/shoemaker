---
title: Secrets and state
description: Which state store a repo needs, how to define, set and read its secrets, and how each machine logs in to Infisical.
order: 6
sources: packages/cli/src/generators/infra/infisical.ts
verified: e1495f2d4f50b1b3719f8919f4a5f504be6994db
---

# Secrets and state

With `secrets: 'infisical'`, values live in a self-hosted Infisical and never
in a dotenv file. The Alchemy stack's `secrets` list (`infra/infisical.ts`) is
the only source of values for deploys, local processes and one-off commands.
Stage `prod` reads Infisical's `prod` environment, and every other stage reads
`dev`.

## Choosing a state store

| Kind of repo | Config |
| --- | --- |
| Deploys from CI | remote `infra.state` (`cloudflare`, `aws` or `postgres`) and `infra.ci` |
| Deploys from workstations only | remote `infra.state` |
| Only uses secrets (a game client, a scripts repo, a desktop app) | `deploy: 'none'`, `state: 'local'` |
| Manages its own Infisical project or identities | remote `infra.state` |

- **Local state** (`.alchemy/`, gitignored) is fine while the stack makes no
  resources: loading secrets never touches state. Move to a remote store
  before adding the first resource. Otherwise a second machine creates
  duplicates, can't see what the first one made, and takes no lock.
- **Repos can share a remote store** if their stack names differ and they run
  the same shoemaker version, which pins Alchemy's.
- **Postgres state** reads its URL from the `STATE_DATABASE_URL` secret.
  `infra:github` may create the project that secret lives in, so export the
  URL in your shell for that one command.
- Remote state holds the values a stack writes with `Infisical.Secret`
  unencrypted, unless the stack adds Alchemy's state encryption.

## Defining and setting

Define each value once with `Secret`, beside the code that reads it. Values
only scripts, builds and CI read go in root `secrets.ts`:

```ts title="secrets.ts"
import { Secret } from 'shoemaker-alchemy/secrets';

export const SentryToken = Secret.redacted('SENTRY_AUTH_TOKEN', {
  description: 'Sentry symbol upload',
});
```

Add the module of each package that defines one to `secretDefinitions` in
`alchemy.run.ts`. Then:

```sh
bun run secrets:check --stage prod                 # every definition prod needs, with its status
bun run secrets:set SENTRY_AUTH_TOKEN               # prompts without echoing
bun run secrets:set MAC_SIGNING_P12_BASE64 --stage prod < cert.b64
```

Run `secrets:check` in CI before a deploy or release. It prints no values, and
exits 1 when one is missing, empty or invalid. The
[package README](../packages/alchemy/README.md#defining-secrets) covers
schemas, optional values, and values a stack fills.

## Reading

- **Effect code** yields the definition: `yield* SentryToken`. A script
  provides [`StackSecrets.layer`](../packages/alchemy/README.md#reading-a-stage-in-effect-code)
  for a named stage and runs directly with `bun`, from the dev shell.
- **Anything else** (shell scripts, Vite, MCP servers) runs under
  `bun run shell --stage <stage> -- <command>`, which passes the values as
  env vars and masks them in piped output.

## Logging in from a workstation

Set `INFISICAL_DOMAIN` on every machine; no repo contains the URL. Then log in
with your own account, which must be a member of the project:

```sh
bun run secrets:login
```

It opens your browser, as `infisical login` does, and stores the token in the
repo's [Alchemy profile](./deploys.md#profiles). The login lasts about 10 days,
or less if your Infisical organization sets shorter sessions. Every stack then
names the same command to log in again. If the page can't reach your terminal,
it shows a token to paste. A profile that already has a machine identity's
login keeps it unless you pass `--replace`.

`alchemy profile edit` offers the same **Browser login** for Infisical, where
`shoemaker-alchemy` is one of the repo's dependencies.

A machine identity's login renews itself. Outside the repo's dev shell, add
`--profile <name>`:

```sh
alchemy profile edit --add Infisical --method universal-auth \
  --set clientId=env:INFISICAL_CLIENT_ID \
  --set clientSecret=env:INFISICAL_CLIENT_SECRET \
  --set apiBaseUrl=env:INFISICAL_DOMAIN
```

Values exported in your shell win over Infisical's, except in
`StackSecrets`. Every stack refuses to log in anywhere but
`INFISICAL_DOMAIN`.

## Logging in from CI

GitHub Actions needs no setup beyond [`infra:github`](./deploys.md#from-github-actions).
Elsewhere, use one of these. The first two also need `INFISICAL_API_URL`, set
to the self-hosted instance:

- `INFISICAL_IDENTITY_ID`, where the platform has OIDC tokens. Alchemy finds
  them on GitLab CI, Vercel and GCP; elsewhere put one in
  `INFISICAL_OIDC_TOKEN`.
- `INFISICAL_TOKEN`, minted with a universal-auth login before the job.
- The runner account's Alchemy profile, with `CI` unset. With `CI=true`,
  profiles are skipped.

## The Infisical project

- **Created for you**: in a repo with `infra.ci` on GitHub, `infra:github`
  creates the project at the slug in `infra.infisicalProject`, with delete
  protection. Your Infisical identity needs permission to create projects.
- **Made by hand**: set `infra.infisicalProject` to its slug or UUID and sync.
  With `infra.ci` on GitHub, use the UUID, so the stack doesn't create another.
- **Handed to Alchemy later**: declare it with `Infisical.Project` from
  [`shoemaker-alchemy/infisical`](../packages/alchemy/README.md#infisical) and
  `deleteProtection: true`, in a stack with remote state, and deploy that once
  with `--adopt`.
