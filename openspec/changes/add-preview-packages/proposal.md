# Proposal

## Why

Trying a change to a `shoemaker-*` package in another repo means releasing it to npm first, or packing tarballs by hand. Alchemy avoids that with a registry of its own (`@alchemy.run/pkg`): every push to `main` and every pull request publishes installable builds, and a project can depend on `main` without a release. This repo should have the same, at `shoemaker-pkg.ethanshoe.dev`.

That registry is this repo's first cloud resource. Its other infrastructure, the Actions secret `RELEASE_TOKEN`, is set by hand today. Both should be code, the way shoemaker already makes generated repos do it (`stacks/github.ts`, from the `alchemy-github-stack` change).

## What Changes

- **A preview registry**, Alchemy's `PkgRegistry`, deployed by this repo's first Alchemy stack (`alchemy.run.ts`) at `shoemaker-pkg.ethanshoe.dev`. Only this repository's Actions runs can publish. A build lives a week; `main`'s latest build never expires.
- **A preview workflow.** Every push to `main` publishes every publishable package. Every pull request publishes the packages it changes and their dependents, and comments the install links. Packing uses Bun, as the npm release does, because `pkg pack` runs pnpm; `pkg publish` does the rest.
- **A GitHub stack** (`stacks/github.ts`) that declares this repository's Actions secrets, `RELEASE_TOKEN` first, from Infisical. Both stacks read Infisical as generated repos' stacks do: through `@alchemy.run/infisical` and the alchemy profile, behind the generator's host guard.
- **Root tooling covers `stacks/`**: typecheck, lint, knip and task inputs, as generated repos already have.
- **README**: how to depend on a preview build of `main` or of a pull request, and how to deploy the two stacks.

Not in this change: a command that pins another repo to a preview (`shoemaker` could do it later), deploying the stacks from CI, rulesets or branch protection as code, and previews for generated repos' own packages.

## Capabilities

### New Capabilities

- `preview-packages`: installable builds of this repo's packages for every push to `main` and every pull request, without an npm release.
- `repo-infrastructure`: this repository's cloud resources and Actions credentials, declared as code and deployed from a workstation.

### Modified Capabilities

None.

## Impact

- **New files**: `alchemy.run.ts`, `alchemy.account.ts`, `stacks/github.ts`, `stacks/actions-secrets.ts`, `stacks/infisical.ts`, `stacks/infisical-guard.ts`, `.github/workflows/preview.yml`, `scripts/pack-preview.ts`, `scripts/check-actions-secrets.ts`.
- **New pins**: `@alchemy.run/pkg`, `@alchemy.run/github` and `@alchemy.run/infisical` at the Alchemy `main` commit the repo already pins. None reaches generated repos: `versions.ts` is unchanged.
- **Standing cost**: one Worker, an R2 bucket, a D1 database and a KV namespace on the personal Cloudflare account, with an hourly cleanup. At this repo's size, all of it within the included amounts of the account's Workers plan (design.md, decision 6).
- **Manual, once, by Ethan**: create a GitHub App, put its id and key and `RELEASE_TOKEN` in Infisical, let the alchemy profile's identity read that project, require approval for fork pull request workflows, and deploy both stacks. Agents never deploy.
- **Other repos**: none change. They opt in by pinning a preview.
