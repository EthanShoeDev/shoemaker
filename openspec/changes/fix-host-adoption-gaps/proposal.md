# Proposal

## Why

Moving bim-as-code onto shoemaker 0.2.13 showed three ways a repo that strays from the generated defaults breaks. It installs an Alchemy package shoemaker doesn't generate, deploys under a non-default alchemy profile, or runs its own CI. Each one stopped a deploy or a typecheck, and the workaround was hand edits that sync either overwrites or leaves to go stale.

## What Changes

- Sync pins every Alchemy package the repo depends on to the one preview commit, in the root catalog and `overrides`. That covers ones the repo added itself (`@alchemy.run/sql`, `@alchemy.run/domain`, a `@distilled.cloud` SDK), not only the ones generators install. Without this, bun installed two builds of `@alchemy.run/sql` and the site's typecheck failed.
- New `infra.profile`: the `infra:*` scripts and `infra:github` pass `--profile <name>`, and CI's commands never do. Since 0.2.13 the scripts no longer run inside `varlock run`, which was the only thing loading `ALCHEMY_PROFILE` from `.env.local`. Alchemy reads it only from the shell while a stack declares `secrets`. The generated env schema no longer lists `ALCHEMY_PROFILE`.
- `infra.ci` no longer requires `ci: 'github'`. A repo with its own CI gets the credentials stack (`stacks/github.ts`, the CI Infisical identity, the `/ci` folder, creating the Infisical project). The deploy workflow still comes only with `ci: 'github'`, whose setup action it runs on.
- `stacks/github.ts` creates Infisical's `prod` `/ci` folder before writing the Cloudflare credentials into it. Alchemy's `Infisical.Secret` needs the folder to exist and Alchemy has no folder resource, so 0.2.13 had the user make it by hand, and `infra:github` failed until they did. `shoemaker-alchemy` gains `Infisical.Folder`, linked to alchemy-run/alchemy#2206, which lists folders as a later slice.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `alchemy-deploy`: CI deploys are validated without requiring `ci: 'github'`, and the deploy workflow needs it. The one-commit Alchemy pin covers every Alchemy package the repo installs. The Cloudflare credentials stack declares the `/ci` folder it writes to.
- `alchemy-secrets`: the infra scripts run alchemy under `infra.profile` when it is set.

## Impact

- `packages/alchemy`: `Infisical.Folder`, in `shoemaker-alchemy/infisical`'s providers.
- `packages/cli`: config schema and renderer (`infra.profile`, the `infra.ci` check), the infra script generators, the root `package.json` generator, `versionOf`, and sync, which now reads the repo's manifests before generating.
- `README.md`: infra, CI deploy and Alchemy pin sections.
- Repos made by an older shoemaker pick all three up from `sync`. One that worked around them by hand (an edited `.envrc`, its own overrides, a hand-written `stacks/github.ts`) follows the changeset's steps.
