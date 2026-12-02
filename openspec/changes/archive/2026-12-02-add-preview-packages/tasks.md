# Tasks

Tasks marked **[Ethan]** are manual, or deploy, which agents never do. Every other task also passes `bunx turbo run lint:check` and `bun run test`. Nothing here runs `infra:*`; stacks are proven by typecheck and tests.

## 1. Root tooling for stacks

- [x] 1.1 Extend the root tsconfig, the root `oxlint:check`/`oxlint:fix` scripts, knip's root entries and the root typecheck and oxlint task inputs to `stacks/**`; verify a deliberate type error and a lint error in a scratch `stacks/` file each fail `lint:check`, then remove it.
- [x] 1.2 Add `@alchemy.run/pkg`, `@alchemy.run/github` and `@alchemy.run/infisical` to the root catalog at the Alchemy commit already pinned; verify one copy of every Alchemy package in `bun.lock` and the `effect-versions` check passes.

## 2. Packing

- [x] 2.1 Write `scripts/pack-preview.ts` (design.md decision 2), reusing `pack-local`'s build and packing; verify with tests that a manifest validates against `@alchemy.run/pkg/Manifest`, that no packed `package.json` has a `workspace:` or `catalog:` spec or a `./src` export, and that inter-package dependencies point at the right content URLs.
- [x] 2.2 Make the repack reproducible; verify a test that packs twice from the same tree gets identical SHA-256s, and that changing one package changes only it and its dependents.
- [x] 2.3 Verify a consumer: install the packed `shoemaker-admin` and `shoemaker` tarballs, from file URLs standing in for the registry, into a scratch Bun project and typecheck an import of `shoemaker-admin/access` (spec "A preview installs like the release").

## 3. Stacks

- [x] 3.1 Write `alchemy.account.ts` with `refuseOtherAccounts()` for repository `EthanShoeDev/shoemaker`, and `alchemy.run.ts` with `PkgRegistry` at `shoemaker-pkg.ethanshoe.dev`; verify by typecheck, and a test that the guard throws for a non-personal profile and passes in this repository's Actions.
- [x] 3.2 Write `stacks/actions-secrets.ts` and `stacks/github.ts` (the `RELEASE_TOKEN` secret and the `PKG_REGISTRY_READY` variable); verify by typecheck.
- [x] 3.3 Write `scripts/check-actions-secrets.ts` and add it to the root lint checks; verify it passes now and fails, naming the secret, on a workflow that reads an undeclared one.
- [x] 3.4 Write `stacks/infisical-guard.ts` and `stacks/infisical.ts` (design.md decision 5), use them as both stacks' `secrets`, and add the `infra:plan`, `infra:deploy`, `infra:destroy` and `infra:github` scripts running alchemy directly; verify a test that the guard matches the generator's `guardSource`, and one that it fails without `INFISICAL_DOMAIN`, naming it, before any request.

## 4. Workflow and docs

- [x] 4.1 Write `.github/workflows/preview.yml` (design.md decision 3), skipped unless `vars.PKG_REGISTRY_READY` is `true`; verify with `actionlint` and that the release workflow is untouched.
- [x] 4.2 Check whether `shoemaker sync` rewrites `shoemaker-*` specs pinned through root `overrides` in a generated sample; record the answer in design.md and write the README's pinning advice from it.
- [x] 4.3 README: depending on a preview of `main` or a pull request (resolving a tag to its content URL, pinning all `shoemaker-*` together), the manual steps and the deploy, and the registry's limits; add a changeset; verify every command in it against the scripts.

## 5. Going live

- [x] 5.1 **[Ethan]** Create the GitHub App (`checks: write`, `pull_requests: write`, `actions: read`) and install it on `EthanShoeDev/shoemaker`; `bun run infra:infisical` (the `shoemaker` Infisical project, from `shoemaker-alchemy`'s `Infisical.Project`; the profile's identity needs permission to create projects), then add `GH_APP_ID`, `GH_APP_PRIVATE_KEY` and `RELEASE_TOKEN` to its `prod`; set "Require approval for all outside collaborators" for fork pull request workflows.
- [x] 5.2 **[Ethan]** `bun run infra:deploy`, then `bun run infra:github`; confirm the next push to `main` publishes and `https://shoemaker-pkg.ethanshoe.dev/shoemaker-admin/branch:main` resolves.
- [x] 5.3 **[Ethan]** Open a pull request; confirm the install comment and that a scratch project installs its `pr:<n>` build.

## Workflow follow-up

- Archive the change once 5.3 is confirmed.
