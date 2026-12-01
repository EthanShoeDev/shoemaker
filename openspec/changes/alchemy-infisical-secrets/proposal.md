# Proposal

## Why

A generated repo deploys with alchemy, but alchemy never sees Infisical. Every `infra:*` script runs inside `varlock run` or `secretspec run`, which fill `process.env`, and alchemy reads its `Config` from there. CI is worse: `stacks/github.ts` copies the developer's own `INFISICAL_CLIENT_ID` and `INFISICAL_CLIENT_SECRET` into GitHub Actions secrets, next to the Cloudflare deploy token. That is a long-lived credential that can read the whole project, stored outside Infisical.

`@alchemy.run/infisical` closes all of this:
- `Infisical.Secrets` loads an Infisical environment straight into the stack's Effect `Config`, logging in through an alchemy profile locally and through the platform's OIDC token in CI.
- `Infisical.ProjectIdentity` creates the CI identity from code.
- `Infisical.Secret` writes values a stack makes back into Infisical.

bim-as-code's `stacks/github.ts` already runs this way. The last two resources exist only on alchemy `main`, not in an npm release.

## What Changes

- **Every Alchemy package comes from one `main` commit.**
  - Both this repo's root catalog and the versions a generated repo receives (`versions.ts`) pin every `alchemy` / `@alchemy.run/*` package to the pkg.alchemy.run preview build of one `main` commit, `970583f` to start.
  - A generated repo overrides each of them to that build, so only one copy installs.
  - `update-versions` moves them to `main`'s newest commit.
- **The app Stack reads its secrets from Infisical itself.** With a secrets manager on, `alchemy.run.ts` declares `secrets: [Infisical.Secrets(...)]` for the project in `infra.infisicalProject`. Stage `prod` reads Infisical's `prod` environment, every other stage reads `dev`.
- **`infra.infisicalProject` (new, optional): the Infisical project's UUID.** The wizard asks for it. Sync writes it into an owned `stacks/infisical.ts`, shared by both stacks. Doctor fails while it is unset.
- **`infra:*` scripts call alchemy directly**, without `varlock run` / `secretspec run` or the `APP_ENV=` prefix. varlock and secretspec keep serving local app processes from the same project.
- **Local login is an alchemy profile, guarded.**
  - The developer runs `alchemy profile edit --add Infisical` once, with universal auth and the API URL from `INFISICAL_DOMAIN`. The client secret then lives in `~/.alchemy` (0600, outside every repo).
  - Outside CI, the stacks refuse to log in unless the profile's API URL equals `INFISICAL_DOMAIN`. A blank URL would send the client secret to Infisical's cloud.
- **BREAKING for repos with `infra.ci`: GitHub holds only the Infisical login.**
  - `stacks/github.ts` creates the CI identity with `Infisical.ProjectIdentity`: `viewer` role, OIDC trust for this repository's workflows.
  - It writes `INFISICAL_IDENTITY_ID` and `INFISICAL_API_URL` as Actions secrets.
  - It writes the Cloudflare deploy token and account ID into Infisical's `prod` environment, folder `/ci`, with `Infisical.Secret`, instead of into GitHub.
  - `deploy.yml` grants `id-token: write`, loads `/ci` alongside the stage's environment, and runs the credential preflight for Infisical and GitHub (and AWS) only. The `CLOUDFLARE_*` and `INFISICAL_CLIENT_*` Actions secrets go away.
- **Generated docs.** These say where deploy-time secrets come from now: the Infisical comments in `.env.schema` and `secretspec.toml`, the AGENTS.md secrets region, and the README.
- **Doctor.** A new check reports an alchemy repo with a secrets manager whose `alchemy.run.ts` declares no Infisical source, or whose `stacks/github.ts` still copies the Infisical client credential into GitHub.

## Capabilities

### New Capabilities

- `alchemy-secrets`: where a generated repo's alchemy stacks get their `Config` values, locally and in CI, and how alchemy logs in to Infisical.

### Modified Capabilities

- `alchemy-deploy`:
  - The credentials stack creates the CI identity and writes the Cloudflare credentials into Infisical rather than GitHub.
  - CI credentials come from OIDC and Infisical.
  - Every Alchemy package comes from one `main` commit.

## Impact

- **Versions**:
  - `packages/cli/src/versions.ts`: the alchemy entries become preview URLs, plus `@alchemy.run/infisical`.
  - `scripts/update-versions.ts`.
  - The root `package.json` catalog.
  - The AGENTS.md rules about the Alchemy pin.
- **Config**: `infra.infisicalProject` in the schema and the wizard.
- **Generators**:
  - `generators/infra/alchemy.ts`, `github-stack.ts` and `deploy-workflow.ts`;
  - a new owned `stacks/infisical.ts`;
  - root `overrides`;
  - the secrets header comments;
  - `generators/root/agents.ts`.
- **Doctor**: a new check.
- **Existing repos**: `alchemy.run.ts` and `stacks/github.ts` are seeds that sync never changes, but `deploy.yml` and the scripts are rewritten. The changeset carries ordered agent steps so CI never expects a value the GitHub stack hasn't written yet.
- **Docs**: README (Infra, Secrets, versions).
- **Tests**: generator and doctor unit tests, plus e2e for every alchemy preset at the new pin. Nothing runs `infra:*` or contacts Infisical.
- **Out of scope**:
  - this repo's own stacks (`add-preview-packages`);
  - an Infisical folder resource (the `/ci` folder is created by hand once).
