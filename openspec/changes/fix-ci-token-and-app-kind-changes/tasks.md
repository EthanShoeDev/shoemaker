# Tasks

## 1. Cloudflare login wording

- [x] 1.1 In `packages/cli/src/generators/infra/github-stack.ts`, replace the "OAuth scopes can't mint tokens" comment with the login requirement from design Decision 1 (OAuth with "Account API Token Provisioning" via All Scopes or Custom, or an API token with API Tokens Write; `bunx alchemy profile edit --reconfigure Cloudflare`). Verify a test that renders a Cloudflare stack expects the new text and no "can't mint".
- [x] 1.2 Rewrite README.md's `infra:github` bullet (~line 164) to match. Verify with `grep -n "can't create tokens\|can't mint" README.md packages/cli/src` returning nothing.

## 2. Deploy token permissions

- [x] 2.1 Split `CLOUDFLARE_PERMISSIONS` into the groups every deploy needs and the ones only hand-added resources need. Render the explaining comment from design Decision 2 above the account policy. Verify with a test on the rendered comment and the unchanged group list.
- [x] 2.2 Export `bindsDomain` (or a config-level wrapper) from `generators/infra/alchemy.ts`. When it holds, emit the zone policy (Zone Read, Workers Routes Write, DNS Write on `com.cloudflare.api.account.zone.*` nested under the account), with a comment on scoping it to one zone. Verify with unit tests: a config with a Foldkit or Effect UI `domain` gets two policies, one without a domain gets one.
- [x] 2.3 Confirm the `web` preset (Effect UI `site` with `domain: 'sample.dev'`, `infra.ci`) renders the zone policy, and that its `stacks/github.ts` typechecks against alchemy's `ResourceScope` in `bun run test` e2e. Never run `infra:*`.
- [x] 2.4 Update README's `stacks/github.ts` bullet: the token gets zone permissions when an app has a `domain`, and the comment explains each group.

## 3. App kind changes

- [x] 3.1 Add optional `apps: Record<string, AppKind>` to `Lock` in `engine/lock.ts`, and write it from the config on every sync. Verify with lock tests: an old lock without `apps` parses, and `renderLock` output is deterministic (keys sorted).
- [x] 3.2 Compute the apps whose config kind differs from the locked kind. In `plan.ts` `classify`, for seeds under `apps/<name>/` of a changed app: create when missing (no "deleted by user"), update when the disk fingerprint matches the lock, otherwise conflict naming the kind change (forceable). Verify with plan tests for all three cases, using the in-memory repo.
- [x] 3.3 Add a `remove` outcome for orphans under a changed app whose fingerprint matches the lock. Apply it through the existing removal path, drop their lock entries, and keep edited orphans reported with the kind change in the reason. Verify with plan and sync tests: foldkit → effect-ui on an untouched app leaves exactly the Effect UI starter files and a lock with `effect-ui`.
- [x] 3.4 Show kind-change conflicts and removals in `engine/report.ts`. Verify with a report snapshot test.
- [x] 3.5 Report an unsynced kind change in `shoemaker doctor` as an `app-kinds` finding (config kind ≠ lock kind, fix "run `shoemaker sync`"). It lives in `commands/doctor.ts`, beside the sync plan it reads, because doctor checks see only the repo, not the config. Verified through the plan's `kindChanges` tests.
- [x] 3.6 Document in README (sync section) that changing an app's `kind` replaces its untouched starter files and keeps edited ones as conflicts. Update the `effect-ui-app` / `effect-ui-native-app` "Sync keeps the … own code" wording only if the delta conflicts; otherwise the new `starter-files` spec covers it.

## 4. Ignored TypeScript folders

- [x] 4.1 Add a doctor check `ignored-sources` (design Decision 4): `git ls-files --others --ignored --exclude-standard --directory`, keep directories holding `.ts`/`.tsx`/`.mts`/`.cts`, drop `.external/`, `node_modules`, dot-folders and `dist`/`tmp`/`coverage`/`build`. One finding per folder, with the fix "move it into `.external/`". No findings outside a git repo. Verify with tests on a temp git repo: `docs/cloned-repos-as-docs` with a `.ts` file is reported; the same clone under `.external/` and a `dist/` with `.d.ts` are not.
- [x] 4.2 Have `adopt` run that check after its sync and print findings. Verify with an adopt test on a repo with an ignored clone.
- [x] 4.3 README: under TypeScript coverage, say that reference clones go in `.external/`, and that doctor flags ignored TypeScript folders elsewhere because the root typecheck and lint would read them.

## 5. Changeset and integration

- [x] 5.1 Add `.changeset/ci-token-and-app-kinds.md` (`'shoemaker': patch`) describing all four fixes. Include numbered steps for existing repos: (1) replace the Cloudflare login comment in `stacks/github.ts`; (2) if any app has a `domain`, add the zone policy as a second entry in `DeployToken`'s `policies`; (3) if `infra:github` failed with "Unauthorized to access requested resource", run `bunx alchemy profile edit --reconfigure Cloudflare` and choose All Scopes (or Custom with "Account API Token Provisioning"); (4) run `bun run infra:github` from a workstation and watch the next CI deploy; (5) move gitignored reference clones into `.external/`. Verify that the file lints under `bunx turbo run lint:check --filter=shoemaker`.
- [x] 5.2 Run `bunx turbo run lint:check --filter=shoemaker` and `bunx turbo run test` (includes e2e over every preset, `sync --check` with no drift). Both pass with zero warnings.
- [x] 5.3 `bun run openspec validate fix-ci-token-and-app-kind-changes --strict` passes.

## Workflow follow-up

- After a real CI deploy in a repo with a custom domain proves the three zone groups, note it in the archive. If a group is missing, a follow-up patch adds it.
