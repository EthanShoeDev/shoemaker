# Proposal

## Why

A generated repo can't follow alchemy's CI guide without fighting shoemaker. The guide puts a credentials stack in `stacks/github.ts`, but the root tsconfig, root lint, knip and the root task inputs only cover top-level `*.ts`. A file there goes unchecked, and the generated AGENTS.md tells agents not to touch the files that would fix it. In one project, an agent argued with Ethan and renamed his file to fit the tooling. More generally, no folder of TypeScript should ever end up outside typecheck without someone noticing.

## What Changes

- **Every TypeScript file in a generated repo is typechecked, linted and dead-code checked, wherever it sits.**
  - The root tsconfig, lint, knip and task inputs cover every root-level folder, not just top-level files.
  - Package tsconfigs cover their whole package except build output.
  - A new `shoemaker check ts-coverage`, part of the root lint checks, fails on any tracked TypeScript file no tsconfig includes.
- **`infra.ci` (new, optional): deploy from GitHub Actions, the way alchemy's CI guide does it.**
  - `stacks/github.ts` is a starter credentials stack.
    - Cloudflare: it mints a scoped account API token and writes `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets.
    - AWS: it creates GitHub's OIDC provider and a role, and writes `AWS_ROLE_ARN` and `AWS_REGION` as Actions variables.
    - Both: it copies the Infisical credentials from the developer's environment into Actions secrets.
  - `bun run infra:github` deploys it at stage `prod`.
  - `.github/workflows/deploy.yml` deploys `prod` from main after CI passes.
  - `infra.ci.previews` (default on, as the guide does) also deploys a `pr-<n>` stage per pull request, posts its URLs on the PR and destroys the stage when the PR closes.
- **Local infra scripts use fixed stages.**
  - `infra:deploy`, `infra:plan` and `infra:destroy` target `prod`. `infra:dev` targets `dev`. Neither is alchemy's per-user `live_$USER` / `dev_$USER`.
  - `infra:deploy` passes `--yes`. `infra:destroy` still asks.
  - **BREAKING** for existing repos: a repo that deployed to `live_<user>` now deploys a new `prod` stage next to it (migration steps in the changeset).
- **AGENTS.md.** Generated repos tell agents that every TypeScript file is checked wherever it sits. They also say that generated tooling never justifies moving or renaming the user's files, and that a blocker is reported up front, not worked around silently.

## Capabilities

### New Capabilities

- `typescript-coverage`: every TypeScript file in a generated repo is in some tsconfig, and the tooling around typecheck (lint, knip, task inputs) sees the same files.
- `alchemy-deploy`: how a generated repo deploys its alchemy stacks, both locally (scripts, stages, confirmation) and from GitHub Actions (credentials stack, deploy workflow, previews).
- `agent-instructions`: what the generated AGENTS.md tells coding agents about generated tooling.

### Modified Capabilities

None (no specs exist yet).

## Impact

- **Config**: `infra.ci` in `shoemaker.config.ts`, plus wizard questions for it.
- **Generators**:
  - root tsconfig, package tsconfigs, root package.json scripts, `knip.ts`, turbo and nx root task inputs
  - the alchemy infra generator
  - a new deploy workflow
  - the AGENTS.md tooling region
- **Checks**: a new `ts-coverage` repo check and doctor check.
- **Existing repos**: sync rewrites the owned tooling files and scripts. Newly covered files may surface type or lint errors that were always there. Moving a hand-written credentials stack, and the stage rename, are changeset steps for an agent.
- **Docs**: README (Infra and Tooling sections).
- **Tests**: e2e presets gain an `infra.ci` preset per cloud. Infra is proven by typecheck and tests only; nothing runs `infra:*`.
