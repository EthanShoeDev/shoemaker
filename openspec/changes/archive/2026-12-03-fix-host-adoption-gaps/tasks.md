# Tasks

## 1. Alchemy pins

- [x] 1.1 Sync reads the root and workspace manifests and passes their dependency names to generation; the Alchemy ones join the root catalog and `overrides` at the pinned commit's build; verify with a sync test that reads an `apps/*` manifest, and a root generator test for `@alchemy.run/sql` and a `@distilled.cloud` SDK.

## 2. Alchemy profile

- [x] 2.1 Add `infra.profile` to the config schema and renderer; the workstation scripts (`infra:*`, `infra:github`) pass `--profile`, CI commands don't, and the env schema drops `ALCHEMY_PROFILE`; verify with a config round-trip and an infra generator test over every script and the deploy workflow.

## 3. CI deploys without generated CI

- [x] 3.1 Drop the `ci: 'github'` requirement from `infra.ci` validation, keeping it for the deploy workflow; verify with a config round-trip of `infra.ci` with `ci: 'none'` and a test that the repo gets `stacks/github.ts` and `stacks/infisical.ts` and no workflow.

## 4. Docs and release

- [x] 4.1 Update the README's infra, CI deploy and Alchemy pin sections, and add a patch changeset with steps for a repo that worked around these by hand; verify `bunx turbo run lint:check` and `bunx turbo run test` pass.

## 5. The /ci folder

- [x] 5.1 Add `Infisical.Folder` to `shoemaker-alchemy/infisical` (create, rename, delete, unowned unless the generation being replaced) with tests against a fake of Infisical's folder API, and declare `/ci` in the Cloudflare `stacks/github.ts` before the two secrets, whose `path` is its `secretPath`; verify with the alchemy package tests and the credentials stack generator tests, by slug and by UUID.
- [x] 5.2 Update the READMEs and `UPSTREAM.md`, and add a patch changeset with steps for a repo that made `/ci` by hand.

## Workflow follow-up

- Archive the change once released.
