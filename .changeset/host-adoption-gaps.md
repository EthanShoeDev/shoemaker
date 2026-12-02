---
'shoemaker': patch
---

Three fixes for repos that stray from the generated defaults:

- Sync pins every Alchemy package a repo depends on to the one preview
  commit, in the root catalog and `overrides`. That includes ones the repo
  added itself, such as `@alchemy.run/sql`, `@alchemy.run/domain` or a
  `@distilled.cloud` SDK. Before, only the ones shoemaker installs were
  pinned, and bun could install two builds of the rest.
- New `infra.profile`: the `infra:*` scripts and `infra:github` run under
  that alchemy profile (`--profile`), and CI never names one. Since 0.2.13
  the scripts no longer run inside `varlock run`, and alchemy reads
  `ALCHEMY_PROFILE` only from the shell, so setting it in `.env.local`
  stopped working. The env schema no longer lists it.
- `infra.ci` no longer requires `ci: 'github'`. A repo with its own CI gets
  `stacks/github.ts`, the CI Infisical identity, the `/ci` folder and
  creating the Infisical project, and deploys from its own workflow. The
  deploy workflow still comes only with `ci: 'github'`.

A repo that worked around these by hand:

1. Run `bunx shoemaker@latest sync`, then `bun install`. Check that
   `bun.lock` has one build of each `@alchemy.run/*` package, and delete any
   Alchemy entry you added to `overrides` by hand that sync now writes.
2. If `.envrc` or your shell sets `ALCHEMY_PROFILE` only for this repo's
   scripts, set `infra.profile` in `shoemaker.config.ts` to that profile
   instead, sync, and restore `.envrc` to what sync writes (`use flake`).
   Remove `ALCHEMY_PROFILE` from `.env.local`; nothing reads it there.
3. If the repo has its own CI and wrote `stacks/github.ts` by hand, set
   `infra.ci: { repository: 'owner/name' }`, keep `ci: 'none'`, and sync.
   Sync seeds `stacks/github.ts` only when the file is missing, so to take
   the generated stack, move yours aside first and port anything it adds.
   Before deploying it, plan it from a workstation
   (`alchemy plan --config stacks/github.ts --stage prod`) and check that it
   updates the resources your stack made rather than replacing them.
