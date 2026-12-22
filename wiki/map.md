---
title: Map
description: Where things live in the repository, and which folder a change starts in.
order: 2
sources: packages/cli/src/generators/index.ts, packages/cli/src/commands/index.ts, packages/cli/src/versions.ts, scripts/lib/pack-local.ts
verified: f3ee33bb027768095505c4c4adeacf09ba4fea92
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
  generated repo receives. Nothing else may name one. Its `CATALOG_FOLLOWS`
  lists the pins this repo's root catalog holds too, which
  `update-versions` moves together.
- `test/e2e.test.ts` and `test/presets.ts`: every preset generated, installed
  and checked against locally packed packages. A generator change is proven
  there.

## Packages

:::FileTree
- packages/
  - **cli/** the `shoemaker` CLI (above)
  - oxlint-config/ the lint config every repo extends, this one included
  - oxlint-plugins/ the rules that config runs
  - oxfmt-config/ the formatter config
  - typescript-config/ the base `tsconfig`
  - knip-config/ the unused-code config
  - admin/ `shoemaker-admin`, the admin core without UI
  - edgehog/ `shoemaker-edgehog`, feature flags and error tracking
  - board/ `shoemaker-board`, the agent board on Cloudflare
  - wiki/ `shoemaker-wiki`, this wiki's checker and site
  - alchemy/ `shoemaker-alchemy`, Alchemy resources upstream doesn't ship yet
:::

Each `shoemaker-alchemy` resource is deleted once Alchemy ships its own.

## Scripts and infrastructure

- `scripts/`: releases, preview builds, version and skill updates;
  [Releases and previews](./releases.md) walks through the first two.
  [`lib/pack-local.ts`](../scripts/lib/pack-local.ts) packs every package for
  the e2e test. `bun run update:agent-skills` vendors the skills sync writes:
  run it after editing a skill in `packages/*/skills`.
- `alchemy.run.ts`, `alchemy.account.ts` and `infra/`: this repo's own
  stacks (preview package hosting, GitHub and Infisical setup).

## Plans and requirements

- `openspec/specs`: the requirements, one folder per capability (for
  example [the agent board](../openspec/specs/agent-board/spec.md)).
- `openspec/changes`: proposed changes; [Status](./status.md) lists them.
