# Tasks

## 1. One alchemy commit

- [x] 1.1 Re-pin every Alchemy entry in the root `package.json` catalog to `main` `970583f` (each `https://pkg.alchemy.run/<name>/970583f` redirect's tarball). Run `bun install`. Verify that `bun.lock` has one copy of each Alchemy package, and that `bunx turbo run lint:check` and `bunx turbo run test` pass.
- [x] 1.2 In `packages/cli/src/versions.ts`, replace the `alchemy` npm version with one commit constant and an `alchemyPreview(name)` helper, as `effectUi` does. Point `alchemy` and every `@alchemy.run/*` entry at it, and add `@alchemy.run/infisical`. Verify that `test/versions.test.ts` passes, with a new case asserting every Alchemy entry uses the same commit.
- [x] 1.3 Make the generators add a root `overrides` entry for every Alchemy package a repo installs, at the same URL, beside the Effect family overrides. Verify with root package.json snapshots for an alchemy preset and a non-alchemy one.
- [x] 1.4 Teach `scripts/update-versions.ts` to move the Alchemy pins:
  - resolve `main`'s head with `git ls-remote`;
  - require every pinned name to redirect at that commit;
  - rewrite the `versions.ts` constant and the root catalog's tarball URLs together, or nothing.

  Verify with `bun scripts/update-versions.ts --dry-run` output, and a unit test for the all-or-nothing rule.
- [x] 1.5 Replace AGENTS.md's two Alchemy pin rules with the one in design decision 1, and update the README's versions note. Verify by reading both.

## 2. App Stack loads secrets from Infisical

- [x] 2.1 Add the optional `infra.infisicalProject` (UUID) to `src/config/schema.ts`, and a wizard question shown when alchemy and a secrets manager are on. Verify with `test/engine/config.test.ts`: a UUID is accepted, other strings are rejected, and an old config without the field still loads.
- [x] 2.2 Generate the owned `stacks/infisical.ts` (design decisions 2, 3, 5): `INFISICAL_PROJECT`, `stageSecrets`, and the profile guard. Generate it only with alchemy and a secrets manager. Verify with a generator snapshot per cloud, and that the e2e samples typecheck.
- [x] 2.3 Implement the guard and confirm from alchemy's source that `secrets` entries are built in list order. Prefer alchemy's exported profile modules for reading the profile's Infisical settings. Verify with unit tests on a temporary `ALCHEMY_HOME`:
  - a matching URL passes;
  - a blank or different URL fails before any request;
  - an unset `INFISICAL_DOMAIN` fails;
  - discovery mode and `CI=true` are skipped.
- [x] 2.4 In `src/generators/infra/alchemy.ts`, have `runSource` emit `secrets: stageSecrets` and its import, plus a header comment with the profile command, when `config.secrets !== 'none'`. Add `@alchemy.run/infisical` to the root devDependencies and catalog. Verify with `test/generators/infra/infra.test.ts` snapshots for varlock, secretspec and none.
- [x] 2.5 Make `alchemyCommand` run alchemy bare, and drop the secretspec-only `alchemy` script. Delete `appEnvPrefix` from `src/generators/shared.ts` if nothing else uses it. Verify with the package.json snapshots: `infra:*` scripts are bare and app `dev` scripts are still wrapped. Verify too that knip passes in an e2e sample.
- [x] 2.6 Update the Infisical comments in `src/generators/secrets/varlock.ts` and `secretspec.ts`, and the secrets region in `src/generators/root/agents.ts`, covering three points:
  - deploy-time values come from `stageSecrets`;
  - the alchemy profile is the one credential file allowed, outside the repo;
  - CI uses OIDC.

  Verify with the secrets and root generator snapshots.
- [x] 2.7 Update the README's Infra and Secrets sections to cover:
  - `infra.infisicalProject`;
  - the stage → environment mapping;
  - the profile command and the guard;
  - shell overrides and `--log-level debug`;
  - the rights the developer's identity needs.

  Verify by reading the rendered sections.

## 3. Credentials stack and CI

- [x] 3.1 Rewrite `src/generators/infra/github-stack.ts` after bim-as-code (design decision 4). With a secrets manager it:
  - registers `Infisical.providers()`;
  - writes the Cloudflare token and account with `Infisical.Secret` into `prod` `/ci`;
  - creates the CI identity with `Infisical.ProjectIdentity`;
  - writes `INFISICAL_API_URL` and `INFISICAL_IDENTITY_ID` with `GitHub.Secrets`;
  - drops `INFISICAL_SECRETS`.

  With `secrets: 'none'`, the current Cloudflare Actions secrets stay. Verify with `stacks/github.ts` snapshots per cloud and secrets manager, and that the e2e CI presets typecheck.
- [x] 3.2 In `src/generators/infra/deploy-workflow.ts`, with a secrets manager:
  - add `id-token: write` to deploy and cleanup;
  - pass `INFISICAL_API_URL` and `INFISICAL_IDENTITY_ID`, and no `CLOUDFLARE_*` or `INFISICAL_CLIENT_*`;
  - change the preflight to `alchemy provider check-env Infisical GitHub`, with `AWS` added on AWS.

  Verify with deploy.yml snapshots for Cloudflare and AWS, previews on and off, and `secrets: 'none'`.
- [x] 3.3 Settle the Infisical OIDC binding that limits the identity to this repository's `workflow_run` deploys and `pull_request` cleanup, from Infisical's docs and source, without contacting the instance. Use it in 3.1's generated identity, and document it in its comment. Verify against Infisical's OIDC auth docs.

## 4. Doctor

- [x] 4.1 Add the `alchemy-secrets` doctor check (design decision 7) and register it. Verify with `test/doctor/alchemy-secrets.test.ts` covering:
  - pass;
  - an unset `infra.infisicalProject`;
  - a missing Infisical source;
  - an old GitHub stack;
  - a repo without alchemy.

## 5. Migration and release

- [x] 5.1 Write a `patch` changeset for `shoemaker` with the numbered migration steps from design.md, marking the steps that need Ethan. Verify that `bunx changeset status` lists it, and that the steps match a freshly generated sample's `alchemy.run.ts`, `stacks/infisical.ts` and `stacks/github.ts`.

## 6. Integration

- [x] 6.1 Run `bunx turbo run lint:check --filter=shoemaker` and `bunx turbo run test`, e2e included. Verify every alchemy preset installs the `970583f` builds once, typechecks, and reports no drift on `sync --check`, with no `infra:*` command run and no request to Infisical.

## Workflow follow-up

- Once an npm alchemy release includes `Infisical.ProjectIdentity`, `Infisical.Secret` and `GitHub.Secrets`, propose moving every Alchemy pin back to npm.
- Propose upstream that the Infisical auth provider default a profile's API URL to `INFISICAL_API_URL`, which would make the guard a backstop only.
- Switch this repo's own stacks (`add-preview-packages`) to the same setup in that change.
