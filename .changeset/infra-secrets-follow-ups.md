---
'shoemaker': patch
---

Fixes from moving repos to 0.2.15, Postgres state, a managed `.envrc`, clearer
secrets rules, and stack files in `infra/`.

- **Sync works mid-upgrade.** The published `shoemaker` bin bundles Effect. A
  repo's root `overrides` pin every Effect package to the repo's version, so
  the CLI used to run on the Effect the repo was leaving and
  `bun run shoemaker:sync` crashed (`PathFilter`) during the sync that moves
  it.
- **Every Effect package moves together.** Sync holds an Effect package the
  repo added itself (`@effect/sql-d1`, `@effect/platform-browser`) at
  `effect`'s version in the root catalog, as it already did in `overrides`.
  Root catalog entries count even when no package uses them yet.
- **Postgres state.** `infra.state: 'postgres'` keeps Alchemy state with
  Alchemy's own Postgres store (`@alchemy.run/sql`), its URL read as
  `STATE_DATABASE_URL` from the stack's secrets. It is a remote store, so
  `secrets: 'infisical'` accepts it; `infra.ci` with it needs
  `secrets: 'infisical'`. `bun run infra:github` reads the URL from your
  shell, since that stack may create the Infisical project. Remote state
  (Cloudflare, AWS or Postgres) holds the values stacks write with
  `Infisical.Secret` unencrypted unless the stack adds Alchemy's state
  encryption.
- **`.envrc` is managed.** Sync owns only the `use flake` region; lines
  below it are yours. A `.envrc` you never edited upgrades by itself. The
  generated README shows an optional `alchemy-shell --only ... --timeout 5s
  -- direnv dump` line for loading a few values into the shell, and what that
  exposes.
- **Secrets rules in AGENTS.md.** Who writes a value and who reads it decides
  how it is named: read a hand-entered value once where it is used; bind a
  value a stack makes for its own Worker through `env` instead of publishing
  it; for a published value, the reading module owns the name and the stack
  imports it (infra imports down, never the reverse); a value for someone
  else's code keeps that reader's name.
- **Doctor.** `monorepo-layout` now says where cross-package tests go
  (a workspace package such as `packages/integration`). The secrets check
  also fails on an `.envrc` or `flake.nix` that still runs varlock or
  secretspec, and on the Infisical CLI's `.infisical.json`. A new
  `infra-folder` check fails while `stacks/` remains.
- **BREAKING: stack files live in `infra/`.** `stacks/infisical.ts`,
  `stacks/infisical-guard.ts` and `stacks/github.ts` move to `infra/`.

Existing repos, in order:

1. Bump `shoemaker` (and `shoemaker-alchemy`) to this release and run
   `bun install`, then `bun run shoemaker:sync` and `bun install` again. The
   newly installed CLI is the bundled one, so this works even while the repo
   still pins the Effect it is leaving; no `bunx` is needed.
2. If sync reports a conflict on `.envrc`, run
   `bun run shoemaker:sync --force .envrc`, then add your own lines back
   below the `shoemaker:end dev-shell` marker. Replace any `varlock` or
   `secretspec` line with the README's `alchemy-shell --only` line if the
   repo needs values in its shell, or drop it.
3. Move the stack files sync can't move:
   1. `git mv stacks/github.ts infra/github.ts` (if it exists).
   2. In `alchemy.run.ts`, import `./infra/infisical.ts` instead of
      `./stacks/infisical.ts`.
   3. Move any other file in `stacks/` to `infra/` and fix its imports.
   4. Delete the old `stacks/infisical.ts` and `stacks/infisical-guard.ts`
      that sync reported as orphans, then the empty `stacks/` folder.
   5. Run `bun run shoemaker:sync`, then `bun run shoemaker:sync --check`.
4. A repo that keeps Alchemy state in its own Postgres database:
   1. Set `infra.state: 'postgres'` and `secrets: 'infisical'`, and sync.
      `alchemy.run.ts` is a starter file sync never rewrites, so keep your
      own state setup there or switch it to the generated
      `postgresState({ url: Config.Redacted('STATE_DATABASE_URL') })`.
   2. Put `STATE_DATABASE_URL` in Infisical. Values an older tool kept in a
      subfolder move to the environment's root folder, which
      `infra/infisical.ts` reads.
   3. Delete `.infisical.json` and any Infisical address written in code;
      it comes from `INFISICAL_DOMAIN` and your alchemy profile.
   4. Set up the alchemy Infisical profile on each machine (README).
   5. Upgrade every machine and CI job to the same Alchemy release together:
      Postgres state's format follows Alchemy's.
5. Confirm your login reaches Infisical without touching infrastructure:
   `bun run shell --stage prod -- true` logs `Loaded N values for stage prod`,
   with N above zero.
6. Run `bunx shoemaker doctor`.
