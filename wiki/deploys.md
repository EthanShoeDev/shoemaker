---
title: Deploys
description: How a generated repo deploys with Alchemy - its stacks and stages, the profile guard, and deploys and previews from CI.
order: 7
sources: packages/cli/src/generators/infra/github-stack.ts, packages/cli/src/generators/infra/deploy-workflow.ts, packages/cli/src/generators/infra/profile.ts
verified: e1495f2d4f50b1b3719f8919f4a5f504be6994db
---

# Deploys

With `infra: { kind: 'alchemy' }`, the root `alchemy.run.ts` is the app's stack.
Any other stack is a `*.run.ts` file in `infra/`; the rest of `infra/` is code
the stacks share, and never imports a `.run.ts` file.

## Stages

| Script | Stage |
| --- | --- |
| `bun run infra:dev` | `dev` |
| `bun run infra:plan`, `infra:deploy`, `infra:destroy` | `prod` |
| `bun run alchemy deploy --stage <name>` | any other |

`infra:deploy` doesn't ask to confirm; `infra:destroy` does. A plan already
creates a remote state store that doesn't exist yet.

## Profiles

`infra.profile` names the Alchemy profile the repo deploys with, so a side
project never lands on a work account. The scripts pass it and the dev shell
exports it as `ALCHEMY_PROFILE`. Every stack refuses to run under another
profile, except in CI, where Alchemy reads none.

The guard checks the profile's name, not the account behind it. Credentials
exported in the shell (`CLOUDFLARE_API_TOKEN`, AWS keys) still override it.

## From GitHub Actions

Set `infra.ci: { repository: 'owner/name' }`, with a remote state store. Sync
then writes:

- **`infra/github.run.ts`**, the credentials stack. It creates what CI logs in
  with: a scoped Cloudflare API token, or an AWS role only this repository can
  assume, and with Infisical a read-only machine identity that uses GitHub's
  OIDC token. The AWS role starts with `AdministratorAccess`: replace it with
  a policy covering what the stack deploys.
- **`.github/workflows/deploy.yml`**, with `ci: 'github'`. It deploys `prod`
  once CI passes on the default branch. With `previews`, each pull request
  also deploys `pr-<number>`, comments its URLs, and is destroyed on close.
  Forks never deploy.

Run `bun run infra:github` from your machine before the first deploy, and
again to change the credentials. CI never runs it. It needs:

- **GitHub**: `alchemy profile edit --add GitHub`, and `gh auth login` with the
  `repo` scope (add `workflow` if GitHub refuses to write the secrets).
- **Cloudflare**: a login that can create tokens. That is OAuth with the
  "Account API Token Provisioning" scope, which Basic Scopes leave out, or a
  token with API Tokens Write. On "Unauthorized to access requested
  resource", run `bunx alchemy profile edit --reconfigure Cloudflare`.
- **Infisical**, if used: an identity that can manage the project's machine
  identities and write its secrets.

If you add KV, R2, D1, Queues or Pages resources, check the token's
permission groups in `infra/github.run.ts`: comments mark what each needs.

## From Gitea

Set `forge: 'gitea'` in `infra.ci`. Sync then leaves GitHub's files out, and
the credentials stack (`infra/gitea.run.ts`) and the deploy workflow are yours
to write. [`shoemaker-alchemy/gitea`](../packages/alchemy/README.md#gitea) sets
the repository's Actions secrets and variables.
