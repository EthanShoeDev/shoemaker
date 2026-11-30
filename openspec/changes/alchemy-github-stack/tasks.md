# Tasks

## 1. Package coverage

- [x] 1.1 Change `packageTsconfig` (`src/generators/shared.ts`) to `include: ["**/*"]` with a per-kind `exclude` (`dist`, `coverage`; `android`, `ios` for Expo). Move Foldkit's and Expo's tsconfigs to the same shape. Verify with generator tests that each kind's tsconfig snapshot shows the new include and exclude.
- [x] 1.2 Add a generator test that a package file outside `src/`/`test/`/`scripts/` (e.g. `e2e/home.ts`) is listed by `tsc --listFilesOnly` for that package, and a `dist/*.d.ts` is not. Verify that `bun run test` passes.

## 2. Root coverage

- [x] 2.1 Change the root tsconfig (`rootTsconfig` in `src/generators/root/tooling.ts`) to `include: ["**/*"]` with `exclude` built from the rendered workspace folders, and update its comment. Verify with a snapshot test per task runner.
- [x] 2.2 Change root `oxlint:check` and `oxlint:fix` (`src/generators/root/package-json.ts`) to lint `.` with one `--ignore-pattern '<ws>/**'` per workspace folder. Update the `script-names` and `command-copies` doctor checks if they key on `*.ts`. Verify with doctor tests and a package-json snapshot.
- [x] 2.3 Replace `rootTsInputs` (`src/generators/task-runner/tasks.ts`) with every TypeScript file in the repo and `tsconfig.json`, without negations (design decision 2). Verify with turbo and nx snapshot tests that the root `typecheck` and `oxlint:*` inputs list them.
- [x] 2.4 Update the README Tooling bullet to say every TypeScript file is typechecked and linted wherever it sits. Verify by reading the rendered section.

## 3. `ts-coverage` check

- [x] 3.1 Add `src/checks/ts-coverage.ts` and register it in `repoChecks`:
  - It lists git-tracked and untracked-unignored `.ts`/`.tsx`/`.mts`/`.cts` files.
  - It runs `tsc -p <dir> --listFilesOnly` for the root and each workspace.
  - It reports each uncovered file with its expected tsconfig, as a tagged error.

  Verify with tests in `test/checks` against a fixture repo: covered passes, an uncovered folder fails naming the files, and a gitignored folder is ignored.
- [x] 3.2 Add the `ts-coverage:check` script and root task (`rootChecks`, inputs: every TypeScript file plus every tsconfig), and the same entry on the fix side. Verify with turbo and nx snapshots that `lint:check:root` depends on it.
- [x] 3.3 Add the doctor check that reuses the check function. Verify with a doctor test on a fixture with an uncovered folder.
- [x] 3.4 Document `ts-coverage` in the README Tooling section next to `effect-versions`. Verify the documented command runs in an e2e sample.

## 4. Local infra scripts

- [x] 4.1 Add `appEnvPrefix` (`src/generators/shared.ts`) so a `prod` script under varlock runs with `APP_ENV=production`; secretspec already takes the profile. Verify with tests for all three managers.
- [x] 4.2 Change `infraScripts` (`src/generators/infra/alchemy.ts`):
  - `infra:deploy` becomes `--stage prod --yes`, and `infra:plan` and `infra:destroy` become `--stage prod`, all under the `production` profile.
  - `infra:dev` becomes `--stage dev` under `development`.
  - Update the `ALCHEMY_STAGE` env description and the alchemy.run.ts header comment.

  Verify with a package-json snapshot per secrets manager.
- [x] 4.3 Update the README Infra bullet: the fixed stages, `--yes` on deploy, and one-off stages through `bun run alchemy`. Verify by reading the rendered section.

## 5. Config and wizard

- [x] 5.1 Add `infra.ci: { repository, previews? }` to the schema (`src/config/schema.ts`):
  - `repository` must match `owner/name`.
  - Validation rejects it without `ci: 'github'`, with deploy `none`, or with state `local`.

  Verify with schema tests for each rejection message.
- [x] 5.2 Add the wizard questions to `init`. They're asked only when the prerequisites hold, the repository is pre-filled from `git remote get-url origin`, and previews default to yes. Add the matching flags. Verify with init tests for flag and `--yes` paths.
- [x] 5.3 Make `adopt` infer `infra.ci` when `stacks/github.ts` exists (`src/adopt/infer.ts`). Verify with an adopt test.
- [x] 5.4 Render `infra.ci` in `shoemaker.config.ts` (`src/config/render.ts`). Verify with a render round-trip test.

## 6. Credentials stack

- [x] 6.1 Render the Cloudflare `stacks/github.ts` seed:
  - It contains the account API token with the guide's nine permission groups, plus `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets.
  - Its stack name is `<name>-github`, it uses the app stack's state, and the owner and repo come from `infra.ci.repository`.

  Verify with a snapshot test. Check the resource names and props against the pinned `@alchemy.run/cloudflare` and `@alchemy.run/github` types.
- [x] 6.2 Render the AWS variant: an OIDC provider, a role trusting `repo:<owner>/<name>:*` with the to-narrow comment, and `AWS_ROLE_ARN` and `AWS_REGION` variables. Verify with a snapshot test against the pinned `@alchemy.run/aws` types.
- [x] 6.3 With secrets on, add the `Config`-read `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET` and `INFISICAL_DOMAIN` secrets. Verify with a snapshot, and that no value is rendered into the file.
- [x] 6.4 Add the `infra:github` script (`--config stacks/github.ts --stage prod --yes`, `production` profile). Add the GitHub provider package to root devDependencies and the catalog, and `stacks/*.ts` to knip's root `entry`. Verify with package-json and knip snapshots.
- [x] 6.5 README: the credentials stack, who runs it, and the profile it needs. The profile needs a Cloudflare API token with API Tokens Write or the Global API Key, not OAuth. GitHub goes through `gh` with `repo` scope, adding `workflow` if refused. Verify by reading the rendered section.

## 7. Deploy workflow

- [x] 7.1 Render `.github/workflows/deploy.yml` (owned):
  - It's triggered by `workflow_run` of CI, with the success and same-repo guards, and checks out `head_sha`.
  - It computes the stage, uses per-stage concurrency without cancel, and runs the setup action.
  - Then it runs `alchemy provider check-env` and deploys `--yes` through the secrets manager with the stage's profile.
  - It passes the cloud credentials (secrets, or OIDC with `id-token: write` on AWS), the Infisical secrets and `GITHUB_TOKEN`.

  Verify with snapshot tests for both clouds × previews on/off.
- [x] 7.2 With previews:
  - Add `pull_request: closed` with a cleanup job that refuses `prod`.
  - Make the deploy skip a PR that is no longer open (`gh pr view --json state`).
  - Grant `pull-requests: write`.

  Verify with a snapshot, and with `actionlint` over the generated workflows if it's in the dev shell.
- [x] 7.3 With previews, render the `GitHub.Comment` block and GitHub provider in the seed `alchemy.run.ts`, posting the stack's URL outputs for pull-request runs only. Verify with a snapshot, and that the e2e sample typechecks.
- [x] 7.5 Bind custom domains per stage in the seed `alchemy.run.ts`: the domain itself on `prod`, `<stage>.<domain>` elsewhere. Verify with a snapshot of the `full`/`web` Foldkit stack.
- [x] 7.4 README: the deploy flow (prod after green CI on main, `pr-<n>` previews, cleanup) and `infra.ci.previews`. Verify by reading the rendered section.

## 8. AGENTS.md

- [x] 8.1 Add the coverage statement and the "keep the user's file locations; report a blocker first; `shoemaker.config.ts`, then `unmanaged`" rule to the tooling region (`src/generators/root/agents.ts`). Add the same guidance to this repo's AGENTS.md if it applies. Verify with an AGENTS.md snapshot.

## 9. Integration

- [x] 9.1 Add `infra.ci` to the e2e presets (`test/presets.ts`): Cloudflare with previews in `web`, AWS without previews in `full`. Add `ts-coverage:check` to what e2e runs. Verify that `bun run test` passes, with `sync --check` reporting no drift and no `infra:*` run.
- [x] 9.2 Write the changeset (`patch`) with the migration steps from design.md: sync and fix newly checked files, move a hand-written credentials stack into `stacks/github.ts`, read-only listing before destroying `live_<user>`, and the seed's PR comment block. Verify the steps by following them in a copy of an e2e sample generated by the previous shoemaker.
- [x] 9.3 Run `bunx turbo run lint:check --filter=shoemaker` and `bunx turbo run test`, and verify both pass with zero warnings.

## Workflow follow-up

- Archive the change after review, and once the first real project has run `infra:github` and a CI deploy.
