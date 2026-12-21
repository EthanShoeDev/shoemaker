---
title: Map
description: Where things live in the repository, and which folder a change starts in.
order: 2
sources: packages/cli/src/generators/index.ts, packages/cli/src/commands/index.ts, packages/cli/src/versions.ts, scripts/lib/pack-local.ts
verified: 873053219d75c628c31d2aefeff0caec3b1ba69e
---

# Map

## The CLI: `packages/cli`

- [`src/commands`](../packages/cli/src/commands/index.ts): `init`, `adopt`,
  `add`, `sync`, `doctor` and `check`.
- [`src/generators`](../packages/cli/src/generators/index.ts): one generator
  per concern (root tooling, task runner, apps, infra, OpenSpec, skills,
  wiki). Each is pure: config in, files out. A file is `owned` (rewritten
  every sync), `seed` (written once), `managed` (regions only) or
  `json-merge` (keys only); [`engine/types.ts`](../packages/cli/src/engine/types.ts)
  says what sync does with each.
- `src/engine`: rendering, the lock file and the sync plan.
- `src/doctor` and `src/checks`: drift sync can't rewrite, and the
  `shoemaker check <name>` commands root scripts call.
- [`src/versions.ts`](../packages/cli/src/versions.ts): every version a
  generated repo receives. Nothing else may name one.
- `test/e2e.test.ts` and `test/presets.ts`: every preset generated, installed
  and checked against locally packed packages. A generator change is proven
  there.

## Shared tooling

`packages/oxlint-config`, `oxlint-plugins`, `oxfmt-config`,
`typescript-config` and `knip-config` are the configs every repo extends,
this one included.

## Products

- `packages/admin`: `shoemaker-admin`, the admin core without UI.
- `packages/edgehog`: `shoemaker-edgehog`, feature flags and error tracking.
- `packages/board`: `shoemaker-board`, the agent board on Cloudflare.
- `packages/wiki`: `shoemaker-wiki`, this wiki's checker and site.
- `packages/alchemy`: `shoemaker-alchemy`, Alchemy resources upstream doesn't
  ship yet, each to be deleted once it does.

## Scripts and infrastructure

- `scripts/`: releases, preview builds, version and skill updates.
  [`lib/pack-local.ts`](../scripts/lib/pack-local.ts) packs every package for
  the e2e test.
- `alchemy.run.ts`, `alchemy.account.ts` and `infra/`: this repo's own
  stacks (preview package hosting, GitHub and Infisical setup).

## Plans and requirements

- `openspec/specs`: the requirements, one folder per capability (for
  example [the agent board](../openspec/specs/agent-board/spec.md)).
- `openspec/changes`: proposed changes; [Status](./status.md) lists them.
