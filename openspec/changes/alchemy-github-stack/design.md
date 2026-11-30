# Design

## Context

Requirements are in the specs (`typescript-coverage`, `alchemy-deploy`, `agent-instructions`). The current state that shapes the approach:

- **Root-only globs.** Four generated artifacts hard-code the root's top-level `*.ts`:
  - the root tsconfig `include` (`generators/root/tooling.ts`)
  - the root `oxlint:check` and `oxlint:fix` scripts (`generators/root/package-json.ts`)
  - knip's root `entry` (`generators/root/tooling.ts`)
  - `rootTsInputs` for the root turbo and nx tasks (`generators/task-runner/tasks.ts`)
- **Package tsconfigs** (`packageTsconfig` in `generators/shared.ts`) include only `src/`, `test/`, `scripts/` and `*.ts`. Foldkit and Expo override this list. Every package already lints `.`.
- **Alchemy scripts** (`generators/infra/alchemy.ts`):
  - `infra:*` wraps the `alchemy` verbs in the secrets manager under the `development` profile, with no `--stage` and no `--yes`.
  - So deploy lands on `live_$USER` and asks for confirmation.
  - `withSecrets` applies its profile only to secretspec. Varlock picks values by `APP_ENV`, which the wrapper never sets.
- **CI.** `ci.yml` (`generators/root/editor-ci.ts`) has workflow-level `cancel-in-progress: true` and runs lint and test in the flake's dev shell through `./.github/actions/setup`. No generated workflow deploys.
- **Alchemy's docs** (CI guide, the cloud tutorials' part 5, project-structure, stages, profiles, state-store, the GitHub provider reference):
  - The app stack is the root `alchemy.run.ts`, the CLI's default `--config`.
  - The credentials stack is `stacks/github.ts`. A person runs it once from a workstation with an admin profile (`alchemy deploy --config stacks/github.ts`). CI never runs it.
  - The deploy workflow pushes main to `prod`, deploys PRs to `pr-<n>` and destroys them on close.
  - It never cancels a deploy in progress.
  - With `CI=true`, alchemy ignores profiles and reads credentials only from environment variables.
  - The docs say nothing about tsconfig.
- **Verified locally** with the pinned compiler (tsgo 7.0.2):
  - `"include": ["**/*"]` with a custom `exclude` still skips `node_modules/` and every dot-folder.
  - `tsc -p <dir> --listFilesOnly` lists exactly the files a tsconfig includes.
  - In the `full` e2e sample, every tracked TypeScript file is covered today. The gaps only appear when someone adds a folder.

## Goals / Non-Goals

**Goals:**

- New folders of TypeScript are checked with no config change, at the root and in every package.
- A generated repo deploys from GitHub Actions the way alchemy's CI guide shows, with credentials minted by code rather than pasted into GitHub.
- Sync carries the tooling changes to existing repos. Only the parts sync can't reach (seed files, stage names) need agent steps.

**Non-Goals:**

- **Managing the repository itself** (`GitHub.Repository`, branch protection, rulesets) from the credentials stack. It writes secrets and variables only, so destroying or re-running it can't touch the repo.
- **Cloudflare two-account setups** (`TEST_`/`PROD_` secrets), from the CI guide. One account per repo.
- **GCP, or deploy targets other than the two clouds shoemaker already deploys to.**
- **Narrowing the AWS role's permissions.** The starter uses the guide's `AdministratorAccess` with a comment to tighten it. The file is a seed, so the repo owns that choice.

## Decisions

### 1. Layout: `alchemy.run.ts` at the root, `stacks/github.ts` beside it

- This is exactly the docs' layout. The CLI's default config stays the app stack, so `infra:deploy` needs no `--config`.
- Only the credentials stack takes `--config stacks/github.ts`, as the docs show.
- **Rejected alternative:** moving both into `stacks/` (`stacks/app.ts`). Every app-stack command would carry `--config`, against the docs' examples, for no gain.
- **Stack name:** the credentials stack is `<name>-github`. State is keyed by stack name and stage, so it never collides with the app stack's `prod`.

### 2. Root coverage: everything outside the workspace folders

- **tsconfig:** the root tsconfig becomes `"include": ["**/*"]`. Its `exclude` holds the workspace folders, taken from the same `workspaces` list the generator already renders (`apps`, `packages`), plus root build output.
- **Lint:** root `oxlint:check` and `oxlint:fix` become `oxlint -c oxlint.config.ts --ignore-pattern '<ws>/**' ... .`. oxlint already honors `.gitignore`.
- **Task inputs:** `rootTsInputs` becomes every TypeScript file in the repo (`**/*.ts`, `.tsx`, `.mts`, `.cts`) plus `tsconfig.json`, with no `!<ws>/**` negations. Turbo applies exclusions after every include, so a negation would also drop the Worker sources that `alchemy.run.ts` imports (`rootInputs` in the alchemy generator). The cost is that the root typecheck reruns when a package's TypeScript changes. It's small, and a stale pass is worse.
- **Rejected:** listing known folders (`stacks/`, `scripts/`). That's the bug this change fixes.
- **Rejected:** a root `tsc -b` with project references. It changes how every package typechecks and caches, for a problem `include` solves.
- **knip:** the root's `entry` gains `stacks/*.ts` when `infra.ci` is set. The alchemy CLI loads those files by path, which knip can't see. knip's default `project` already spans the root, so a stray unused root file is still reported, as it should be.

### 3. Package coverage: `**/*` minus build output, per kind

- `packageTsconfig` defaults to `include: ["**/*"]`.
- Its new `exclude` covers the kind's build output and native folders (`dist`, `coverage`, plus `android` and `ios` for Expo). Dot-folders (`.output`, `.expo`, `.tanstack`) are skipped by the compiler already.
- **Foldkit and Expo** keep their own option lists but move to the same include shape.
- **Why exclude is required:** a `dist/*.d.ts` is gitignored, but the compiler would still read it.

### 4. `ts-coverage` asks the compiler, not a glob reimplementation

- **Coverage:** for each tsconfig the generator writes (root plus every workspace), the check runs `tsc -p <dir> --listFilesOnly` through the repo's `typescript`. A file counts as covered if any tsconfig lists it.
- **Files to check:** `git ls-files --cached --others --exclude-standard`, filtered to `.ts`, `.tsx`, `.mts` and `.cts`.
- **Report:** each uncovered file, with the tsconfig of the workspace it sits in, or the root's.
- **Rejected:** reimplementing include/exclude matching. The compiler's implicit rules (dependency folders, dot-folders, extension sets) would drift from ours.
- **Wiring:** it lives in `checks/` beside the others, is registered as a root `ts-coverage:check` task in `rootChecks`, and its inputs are every TypeScript file plus every tsconfig.
- **Doctor:** it reuses the same function, so `doctor` flags an adopted repo too.
- **Cost:** `--listFilesOnly` resolves imports but doesn't typecheck, about a second per workspace, cached by the task runner.

### 5. Local scripts: fixed stages, `--yes` on deploy, production secrets for `prod`

- **Stages and `--yes`:**
  - `infra:deploy` becomes `alchemy deploy --stage prod --yes`. `infra:plan` and `infra:destroy` (no `--yes`) also target `prod`.
  - `infra:dev` becomes `alchemy dev --stage dev`.
  - `infra:github` becomes `alchemy deploy --config stacks/github.ts --stage prod --yes`.
- **Secrets:** the `prod` scripts wrap in the secrets manager's `production` profile, `dev` in `development`. Varlock has no profile flag and selects by `APP_ENV`, so the `prod` scripts are prefixed `APP_ENV=production`. `withSecrets` itself is unchanged, because `apk:<app>` runs it after `nix develop --command`, where a prefix isn't a program. That script under varlock building with development values is pre-existing and out of scope.
- **Why `prod` locally:**
  - `prod` is the same stage CI deploys to, so a solo developer has one production whichever machine deployed last.
  - alchemy's per-user `live_$USER` exists so teammates don't overwrite each other. That's not this setup.
  - A one-off stage stays `bun run alchemy deploy --stage <name>`.
- **Rejected:** `ALCHEMY_STAGE` defaults in `.env.schema`/`secretspec.toml`. That's invisible at the call site, and an explicit `--stage` overrides it anyway. The `ALCHEMY_STAGE` env entry stays, described as the override for the plain `alchemy` CLI.
- **`infra:destroy` keeps the prompt.** It deletes production.

### 6. Gating: a separate `deploy.yml` triggered by CI's `workflow_run`

- **Triggers:** `deploy.yml` runs on `workflow_run: { workflows: [CI], types: [completed] }`. With previews on, it also runs on `pull_request: { types: [closed] }` for cleanup.
- **Deploy job:**
  - It runs only if the run concluded `success` and `head_repository.full_name == github.repository`. That fork guard matters: a `workflow_run` job has secrets.
  - It checks out `workflow_run.head_sha`.
  - Its stage is `prod` for a push to the default branch, or `pr-<workflow_run.pull_requests[0].number>` for a pull request.
- **Rejected:** deploy jobs inside `ci.yml` with `needs: [lint, test]`. `ci.yml` cancels in-progress runs at the workflow level, which would kill a deploy midway. Adding `closed` to its `pull_request` types would also rerun lint and test on every close.
- **Rejected:** the docs' push-triggered deploy. It doesn't wait for CI, and Ethan chose to wait.
- **Concurrency** is per stage (`deploy-<stage>`, `cancel-in-progress: false`), shared by deploy and cleanup, as in the guide.
- **Steps, in the guide's order:**
  1. the existing setup action (Nix dev shell)
  2. `alchemy provider check-env`
  3. deploy through the secrets manager with `--stage <stage> --yes`
- **AWS:** `id-token: write` plus `aws-actions/configure-aws-credentials` with `vars.AWS_ROLE_ARN` and `vars.AWS_REGION`.
- **Cleanup:** it destroys `pr-<number>` and fails if the computed stage is `prod`.
- **Close race:** a preview deploy starts only if the PR is still open (`gh pr view --json state`). A CI run that finishes after the close can't re-create a destroyed stage.

### 7. The credentials stack's contents follow the guide, per cloud

- **It's a seed**, because the guide expects users to tighten permissions there.
- **Repository:** owner and name come from `infra.ci.repository`, split at render time.
- **State:** the same `state` as the app stack. Validation already requires it to be remote.
- **Cloudflare:**
  - `Cloudflare.ApiToken.AccountApiToken` with the guide's nine permission groups, Secrets Store Write included (`Cloudflare.state()` binds its token on each run).
  - Then `GitHub.Secret` for `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- **AWS:**
  - `AWS.IAM.OpenIDConnectProvider` for `token.actions.githubusercontent.com`.
  - `AWS.IAM.Role` trusting `repo:<owner>/<name>:*`, with the guide's `AdministratorAccess` and a comment to narrow it.
  - `GitHub.Variable` for `AWS_ROLE_ARN` and `AWS_REGION`.
- **Infisical:**
  - With secrets on, `Config.redacted` reads `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET` and `INFISICAL_DOMAIN` from the developer's environment into `GitHub.Secret`s.
  - The domain is a secret, not a variable, so Actions masks it in logs. It must never appear in the repo or its logs.
  - Config failures happen before any resource is planned, which gives the "fail before changing anything" scenario.
- **Deploy workflow env:** it passes the three Infisical secrets, plus the cloud's credentials and `GITHUB_TOKEN`.

### 8. PR comment in the app stack, only with previews

- **Seed edit:** with `previews`, the seed `alchemy.run.ts` registers the GitHub provider and declares one `GitHub.Comment`, but only when running for a pull request, as the CI guide shows.
- **Comment contents:** it lists the stack's URL outputs. A stable logical ID makes each deploy edit the comment instead of adding one.
- **Permissions:** the workflow grants `pull-requests: write` and passes `GITHUB_TOKEN`.
- **Existing repos:** `alchemy.run.ts` is a seed, so they get this through the changeset steps.

### 8b. Custom domains: the apex on `prod`, a subdomain per other stage

- **Rule:** the Stack reads its stage (`yield* Alchemy.Stage`) and binds `domain` on `prod`, or `<stage>.<domain>` elsewhere (`_` becomes `-`, since a hostname can't hold one).
- **Why:** Cloudflare binds a hostname to one Worker. A preview with the same `domain` would fail or take the domain from production.
- **Certificates:** first-level subdomains are covered by Cloudflare's Universal SSL, so `pr-42.sample.dev` needs no extra setup. Each preview's DNS record and certificate are alchemy-owned and go with the stage on destroy.
- **Rejected:** no domain on previews (`workers.dev` only). That's simpler, but previews would then differ from production in origin-dependent behavior (cookies, CORS).
- **Known gap:** Foldkit's prerender origin (`vite.config.ts`) stays the production domain, so a preview's prerendered pages see `https://<domain>` as their request origin. Only the deployed host's server render sees the preview's.

### 9. AGENTS.md tooling region

- **Two additions:**
  - Every TypeScript file is checked wherever it sits, enforced by `ts-coverage`.
  - Keep the user's file locations. If generated tooling blocks a request, say so first. Then fix it through a `shoemaker.config.ts` option, or as a last resort list the file in `unmanaged` and tell the user it stops receiving updates.
- **Why:** this targets the observed failure, where an agent renamed the user's `stacks/github.ts` to fit root-only globs and then argued against moving it.

### 10. Wizard and config

- **Schema:** `infra.ci: { repository: string /* owner/name */, previews?: boolean }`. `previews` defaults to `true`.
- **Wizard:** it asks "Deploy from GitHub Actions?" only when `ci` is `github`, the deploy target is a cloud and state is remote. It then asks for the repository, pre-filled from `git remote get-url origin` when there is one, and whether to deploy previews.
- **Adopt:** `adopt` infers `infra.ci` when it finds `stacks/github.ts`.

## Risks / Trade-offs

- **[Newly covered files fail typecheck or lint in existing repos]** → That's the point, but it can turn a sync red. The changeset steps say to fix those files, or delete them if they're dead.
- **[`prod` from a laptop ships uncommitted code]** → The next CI deploy from main overwrites it. README and AGENTS.md (the existing "never run `infra:*` without permission" rule) keep agents from doing it.
- **[Old `live_<user>` resources linger after the stage switch]** → The changeset step tells the agent to list that stage's resources read-only, then ask the user before destroying it.
- **[`workflow_run` runs the default branch's `deploy.yml`]** → A PR that edits `deploy.yml` doesn't test its own edit. That's acceptable, and it's also what keeps a PR from rewriting the job that holds secrets.
- **[Cloudflare OAuth profiles can't mint API tokens]** → The README says the profile that runs `infra:github` needs a Cloudflare API token with API Tokens Write, or the Global API Key, as the guide says.
- **[The docs disagree on whether GitHub needs the `workflow` scope for Actions secrets]** → The README asks for `repo` and says to add `workflow` if writing secrets is refused.
- **[The guide's nine Cloudflare permission groups are broader than a given repo needs]** → The stack is a seed, so the repo can drop groups. A missing group shows up as a permission error on the first CI deploy.
- **[`--listFilesOnly` behaves differently in a future tsgo]** → The e2e test runs `ts-coverage` in every preset, so a regression fails here first.

## Migration Plan

**Reaches existing repos through `sync`:**

- the tsconfigs, root scripts, knip region and task inputs
- the `ts-coverage` task
- `deploy.yml`, once `infra.ci` is set
- the AGENTS.md region

**Agent steps in the changeset:**

1. Run `bunx shoemaker sync`. Fix or delete any file the wider typecheck and lint now report.
2. If the repo already has a hand-written credentials stack (for example a root `alchemy.github.ts`):
   1. Set `infra.ci` in `shoemaker.config.ts`.
   2. Sync, so `stacks/github.ts` is written.
   3. Move the hand-written stack's resources into it, keeping its logical IDs and stack name so state carries over.
   4. Delete the old file and its script, and any hand-written deploy workflow.
3. Stages:
   1. List the resources in the old `live_<user>` stage (`alchemy state list`, read-only).
   2. Ask the user before running `bun run alchemy destroy --stage live_<user>`.
   3. The next `infra:deploy` creates `prod`.
4. With previews on, add the PR comment block from a freshly generated `alchemy.run.ts` to the repo's own (it's a seed).

**Rollback:** pin the previous shoemaker and sync again. The stacks keep their state.

## Open Questions

- Whether `alchemy provider check-env` checks the GitHub provider when only `GITHUB_TOKEN` is set. It changes which env the preflight step passes, not the design. Confirm against the pinned alchemy while implementing.
