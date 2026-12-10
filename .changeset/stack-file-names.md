---
'shoemaker': patch
---

Stacks are named `*.run.ts`, so `infra/` shows which files deploy and which are code the stacks share.

- **BREAKING: `infra/github.ts` is now `infra/github.run.ts`.** `alchemy.run.ts` stays at the root. Deployed resources are not affected: Alchemy keys state by stack name and stage, not by file.
- **Sync never writes a second credentials stack.** While the old file exists, sync reports a conflict with the `git mv` to run, and `--force` doesn't override it. `infra:github` already points at the new path by then, so it fails instead of deploying a starter.
- **knip** treats only `infra/**/*.run.ts` as entry points, so it now reports unused files and exports in the rest of `infra/`. Exports of the generated `infra/infisical.ts` are exempt.
- **Doctor**: `infra-folder` fails on a stack in `infra/` not named `*.run.ts`, and `alchemy-profile` checks every stack for `refuseOtherProfiles()`, not only the generated two.
- **AGENTS.md** states the rule.

Existing repos with `infra.kind: 'alchemy'`, in order:

1. Before syncing, rename each stack in `infra/`, which is any file there with `export default Alchemy.Stack(`: `git mv infra/github.ts infra/github.run.ts`. Leave shared code, and scripts run with `bun`, as they are. Commit the renames, since sync needs a clean tree.
2. Bump `shoemaker` to this release, run `bun install`, then `bun run shoemaker:sync`. It updates the `infra:github` script and `knip.ts`.
3. Update what sync doesn't own: package scripts and docs that name the old path, such as a hand-written `infra:github` with `--config infra/github.ts`, and `knip.ts` entries outside the managed region. An `ignoreIssues` entry for `infra/infisical.ts` exports is no longer needed.
4. If a file in `infra/` imports a `.run.ts` file, move what it needs into a shared file.
5. Run `bunx shoemaker doctor` and the root checks. Fix or delete what knip now reports in `infra/`. Prove the stacks with typecheck only: never run `infra:*` to test the rename.
