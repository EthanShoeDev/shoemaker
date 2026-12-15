---
'shoemaker': patch
---

Options for a repo with tooling of its own, so an adopted repo takes sync's
output as it is instead of patching shoemaker:

- `testRunner: 'bun'`: a repo of library packages tests on Bun's runner
  (`bun test --pass-with-no-tests` per package, `bun test packages` at the
  root), with no vitest, a `bun:test` starter test, and AGENTS.md and
  `doctor`'s `no-bun-test` to match. A config with an app is rejected.
- `checks`: root scripts the repo writes itself, run by `lint:check` (and
  their `fix` by `lint`), cached by their `inputs` or never cached without
  them. `doctor` fails on a check whose script the root `package.json` lacks.
- `ignore`: globs oxlint, oxfmt, knip and jscpd all skip.
- `versions`: a version in place of shoemaker's, by package name (a preview
  build's URL until its release). `SHOEMAKER_VERSION_OVERRIDES` still wins;
  an unknown package or `latest` is rejected.
- `infra.scripts: false`: no `infra:*` scripts, for a repo whose stages are
  its own; AGENTS.md names Alchemy itself instead.
- `infra.agentsMayRun: true`: AGENTS.md lets agents run Alchemy's dev, plan
  and deploy without asking. A destroy still needs the user.

And for every repo:

- `nix:fmt:check` and `nix:fmt:fix` format every tracked `.nix` file, not
  only `flake.nix`, so a repo with Nix modules may now see unformatted files.
- knip treats `scripts/**/*.ts` as entry points (files run by path).
- A package whose sources are all ignored passes oxlint instead of failing on
  no files.

To bring an existing repo along:

1. **Update.** Bump the `shoemaker` packages, run `bunx shoemaker sync`, then
   `bun install`.
2. **Nix formatting.** If the repo has `.nix` files besides `flake.nix`, run
   `bun run nix:fmt:fix` and commit what it changes.
3. **Drop a local patch.** A repo that patched shoemaker for these options
   (a `patches/shoemaker@*.patch` listed in `patchedDependencies`) deletes
   the patch file and its `patchedDependencies` entry, keeps its
   `shoemaker.config.ts` as it is (the option names are the same), and runs
   `bun install` and `bunx shoemaker sync --check`, which must report no
   drift.
4. **Check.** Run `bunx turbo run lint:check`, `bun run test` and
   `bunx shoemaker doctor` until all pass. A failure on `own-checks` names a
   `checks` entry with no root script: add the script or drop the entry.
