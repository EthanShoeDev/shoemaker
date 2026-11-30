---
'shoemaker': patch
---

Every TypeScript file in a generated repo is typechecked and linted wherever
it sits:

- The root tsconfig includes every folder outside `apps/` and `packages/`,
  not just top-level `*.ts`. Root lint covers the same files, and so do the
  root typecheck and lint cache inputs.
- Each package's tsconfig takes its whole folder except build output, not
  just `src/`, `test/` and `scripts/`.
- `shoemaker check ts-coverage` (`bun run ts-coverage:check`, part of the root
  lint checks, and a doctor check) fails on any tracked TypeScript file no
  tsconfig includes.

Alchemy follows its docs more closely:

- `infra:deploy`, `infra:plan` and `infra:destroy` target stage `prod`, and
  `infra:dev` targets `dev`, instead of alchemy's per-user `live_$USER` and
  `dev_$USER`.
- `infra:deploy` no longer asks to confirm; `infra:destroy` still does.
- On AWS, the app Stack layers `AWS.providers()` under the other providers
  instead of merging them in parallel.
- A Foldkit `domain` is bound only on `prod`; other stages get
  `<stage>.<domain>`.
- `infra.ci: { repository: 'owner/name', previews? }` adds the CI deploy from
  alchemy's CI guide:
  - `stacks/github.ts`, a credentials stack you deploy with
    `bun run infra:github`
  - `.github/workflows/deploy.yml`, which deploys `prod` after CI passes, and
    with `previews` (default on) a `pr-<number>` stage per pull request,
    destroyed when it closes
  - a pull-request comment with the preview's URLs
- `init` asks for it when infra and CI allow it, or takes `--ci-deploy
  owner/name` and `--no-previews`; `adopt` reads it from `stacks/github.ts`.
- AGENTS.md tells agents that new folders need no config, and that generated
  tooling never justifies moving the user's files.

`sync` rewrites the tsconfigs, root scripts, knip region, task inputs, the
workflows and the AGENTS.md region. A coding agent finishes the rest in the
existing repo:

1. Run `bunx shoemaker sync`, then the repo's lint and typecheck. Fix each file
   the wider checks now report, or delete it if it is dead code. Files outside
   `src/`, `test/` and `scripts/` were never checked before, so expect errors
   there.
2. The stage moved from `live_<user>` to `prod`. Before the next
   `infra:deploy`, list what the old stage holds, read-only:
   `bun run alchemy state list` (with the repo's `--backend` and `--profile`).
   Show the user, and ask before running
   `bun run alchemy destroy --stage live_<user>`. If the user wants to keep
   the old stage's resources (a domain or data), stop and ask how to move
   them; do not destroy them.
3. To deploy from GitHub Actions:
   1. Add `ci: { repository: '<owner>/<name>' }` under `infra` in
      `shoemaker.config.ts` and run `bunx shoemaker sync`, which writes
      `stacks/github.ts`, `deploy.yml` and `infra:github`.
   2. If the repo already has a hand-written credentials stack (for example
      a root `alchemy.github.ts`), move its resources into
      `stacks/github.ts`, keeping its stack name and logical IDs so its state
      carries over. Then delete the old file, its script, and any
      hand-written deploy workflow.
   3. Ask the user to run `bun run infra:github`. It uses their alchemy
      profile and real credentials, so never run it yourself.
4. `alchemy.run.ts` is a starter file, so sync leaves it alone. Compare it with
   a fresh one (`bunx shoemaker init --yes --no-git` with the same answers,
   in a temporary directory) and port these by hand:
   - the `host(...)` domain binding, if a Foldkit app has a `domain`
   - the `GitHub.Comment` preview block, if previews are on
   - `Layer.provideMerge(AWS.providers())`, if the Stack merges AWS with
     another provider
