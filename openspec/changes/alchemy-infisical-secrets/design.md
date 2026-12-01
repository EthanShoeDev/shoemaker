# Design

## Context

- **Secrets today.** `alchemyCommand` (generators/infra/alchemy.ts) wraps every `infra:*` script in `withSecrets`:
  - varlock: `varlock run --`, plus `APP_ENV=production` for prod;
  - secretspec: `secretspec run --profile <p> --`.

  The wrapper fills `process.env`, and alchemy binds every `Config` read during Construction to the Worker or Lambda.
- **Credentials today.** `stacks/github.ts` copies `INFISICAL_CLIENT_ID`/`INFISICAL_CLIENT_SECRET`/`INFISICAL_DOMAIN` and the Cloudflare token and account into Actions secrets.
- **Seed or owned.** `alchemy.run.ts` and `stacks/github.ts` are seed files: sync never rewrites them. `deploy.yml` is owned, and sync rewrites it. Scripts and dependencies are merged into `package.json`.
- **Versions.** `versions.ts` pins alchemy to npm `2.0.0-beta.87`, and the root catalog pins preview `0cd4236`.
  - npm has `Infisical.Secrets` and OIDC login but not `Infisical.ProjectIdentity`, `Infisical.Secret` or `GitHub.Secrets`. Preview `970583f` (`main` on 2026-12-01) has all of them.
  - `https://pkg.alchemy.run/<name>/<sha>` redirects to a content-hashed tarball. Probes found builds from the last week or so; everything from before 2026-11-24 now returns 404.
- **bim-as-code** (`stacks/github.ts`, `alchemy.run.ts`) runs this setup today: preview pins applied through root `overrides`, `Infisical.ProjectIdentity` for CI, `GitHub.Secrets`, and `Infisical.Secrets` in the app Stack.
- **Alchemy internals this design relies on** (read in source at `970583f`):
  - **Secrets reach credentials.** The `secrets` layer is provided under the providers and the state store, and auth reads credentials through `Config`. So a `CLOUDFLARE_API_TOKEN` loaded from Infisical reaches `Cloudflare.state()` and the Cloudflare providers.
  - **The preflight doesn't load secrets.** `alchemy provider check-env` reads only the process environment and env files, not the stack's `secrets`; it accepts a list of providers to check.
  - **Profile storage.** A profile's Infisical settings (method, client ID and secret, optional `apiBaseUrl`) live under `~/.alchemy`. A blank `apiBaseUrl` means `https://us.infisical.com`. `INFISICAL_API_URL` is read only when logging in from the environment (CI or `INFISICAL_TOKEN`).
  - **The Infisical layer skips offline discovery.** It does nothing during auth-provider discovery (`SuppressMissingProviderConfig`).

## Goals / Non-Goals

**Goals:**
- Deploy-time values come from Infisical through alchemy, the same way on a laptop and in CI.
- GitHub holds only what opens Infisical to CI (the identity's ID and the private URL), never a long-lived credential.
- Values a stack mints live in Infisical, managed by alchemy.
- No path can send the client secret to Infisical's cloud.

**Non-Goals:**
- Changing how local app processes get secrets: varlock or secretspec, with env credentials.
- An Infisical folder or project resource. The project and its `/ci` folder are made by hand once.
- AWS credentials in Infisical: AWS CI already uses an OIDC role, and the `configure-aws-credentials` step runs before alchemy.

## Decisions

### 1. One alchemy commit, everywhere, moved weekly

- **`versions.ts`.** It replaces `alchemy = '2.0.0-beta.87'` with one commit constant and a helper, as `effectUi` does.
  - Every `alchemy` / `@alchemy.run/*` entry, `@alchemy.run/infisical` included, becomes `https://pkg.alchemy.run/<name>/<sha>`.
  - Generators add a root `overrides` entry for each one a repo installs, as they already do for the Effect family, so nested dependencies resolve to the same build.
- **Root catalog.** It moves to the same commit, as content-hashed tarball URLs (its existing form).
- **`update-versions`.** It walks `main`'s 20 newest commits (GitHub API), newest first, stopping at the pinned one. It takes the first commit whose preview build redirects for every pinned name: not every commit is published, and builds appear a while after the commit lands. It rewrites `versions.ts` and the root catalog together, then the lockfile. A commit where any name is missing is never used.
- **AGENTS.md.** Its two Alchemy rules ("versions.ts stays on npm", the `domain` caveat) become one: every Alchemy pin is one `main` preview commit, moved by `update-versions`; go back to npm once a release has `Infisical.ProjectIdentity`, `Infisical.Secret` and `GitHub.Secrets`.

- *Alternative: npm for generated repos, with the CI identity made by hand.* Ethan chose previews: bim-as-code's stack is the default, and it needs `main`.
- *Alternative: `<sha>` URLs in the root catalog too.* Rejected: they keep it in the form `bun.lock` and the AGENTS.md instructions already use.

### 2. The Infisical project and the owned `stacks/infisical.ts`

`infra.infisicalProject` is optional in the schema, because existing configs lack it. It is a UUID: `ProjectIdentity` and `Secret` take only UUIDs. The wizard asks for it when alchemy and a secrets manager are both on.

Sync writes an owned `stacks/infisical.ts` that both stacks import. It exports:
- `INFISICAL_PROJECT`;
- `stageSecrets`: the `secrets` list for a stage;
- the profile guard (Decision 5).

When the project is unset, the module still typechecks, but the stacks fail when they load, with the fix named. Because the file is owned, later fixes to the guard or the folder logic reach every repo through sync. The seeds only import it.

### 3. Secrets list per stack

- **`alchemy.run.ts`:**
  ```
  secrets: stageSecrets
  ```
  For a stage, `stageSecrets` returns:
  1. the guard (local only);
  2. `Infisical.Secrets({ project, environment: stage === 'prod' ? 'prod' : 'dev' })`;
  3. in GitHub Actions with deploy target `cloudflare`, also `Infisical.Secrets({ project, environment: 'prod', path: '/ci' })`.
- **`stacks/github.ts`** lists only the guard. It reads `INFISICAL_DOMAIN` from the shell, and needs nothing from the project.

Decisions within this:
- **`/ci` loads only in CI.** Locally, the minted token would otherwise count as Cloudflare credentials from the environment and override the developer's profile. The credentials stack needs the profile's broader Cloudflare rights to mint that token in the first place.
- **How CI is detected.** CI is `GITHUB_ACTIONS === 'true'` in the shell. That is the only runner the deploy workflow targets, and alchemy exposes no CI flag to the `secrets` callback.
- **Values flow.** Later entries win. The shell stays the implicit last entry, so one-off overrides and the runner's `GITHUB_TOKEN` and AWS variables still work. Nothing reads `.env`.
- **Stage → environment.** `prod` → `prod`, every other stage → `dev`. Previews get development values, as the deploy workflow already intends.

### 4. Credentials stack, after bim-as-code

The providers are the cloud's, GitHub's and `Infisical.providers()`. With `infra.ci` and a secrets manager, the stack does the following:

- **Cloudflare.**
  - It mints the scoped `AccountApiToken` (permission groups unchanged).
  - It writes `CLOUDFLARE_API_TOKEN` (`token.value`) and `CLOUDFLARE_ACCOUNT_ID` with `Infisical.Secret` into `prod` `/ci`.
  - No Cloudflare Actions secret.
- **AWS.** Unchanged: the OIDC role, plus the `AWS_ROLE_ARN` and `AWS_REGION` Actions variables.
- **The CI identity.** It is created with `Infisical.ProjectIdentity`:
  - roles: `viewer`;
  - OIDC discovery URL and issuer: `https://token.actions.githubusercontent.com`;
  - audience: `https://github.com/<owner>` (GitHub's default; alchemy requests none);
  - bound to the `repository` claim (`<owner>/<repo>`), exact, not a subject pattern. Infisical takes globs in `boundSubject`, but GitHub.com repositories created after 2026-07-15 put immutable IDs in the subject (`repo:owner@id/repo@id:…`), which a `repo:<owner>/<repo>:*` pattern misses. The claim covers the deploy jobs and the PR cleanup in either format.
- **GitHub.**
  ```
  GitHub.Secrets({ INFISICAL_API_URL: Config.Redacted('INFISICAL_DOMAIN'), INFISICAL_IDENTITY_ID: ci.id })
  ```

With `secrets: 'none'`, the stack keeps today's Cloudflare Actions secrets and makes no identity.

The developer's own Infisical identity needs project rights to manage identities and write secrets. The README says so.

### 5. Profile guard

This is a `secrets` entry that runs before any Infisical entry:
- **Skips.** It does nothing during auth-provider discovery (the same signal the Infisical layer honours) and when `CI=true`.
- **Otherwise it fails, before any network call, when:**
  - `INFISICAL_DOMAIN` is unset;
  - or the active profile's Infisical `apiBaseUrl` is not exactly `INFISICAL_DOMAIN` (blank included).

  The error message gives the profile command.
- **Reading the profile.** It reads the profile's stored Infisical settings through alchemy's profile modules if they are exported, and otherwise from the profile's file under `ALCHEMY_HOME`/`~/.alchemy`.

The entries are built in list order, so the guard fails first; task 2.3 confirms this.

- *Alternative: README only.* Rejected, because the setup prompt invites skipping the URL field.
- *Alternative: an upstream change making the Infisical auth provider default to `INFISICAL_API_URL`.* Worth proposing, but the guard is needed until then.

### 6. Scripts and workflow

- **Scripts.** `alchemyCommand` drops `withSecrets`, `appEnvPrefix` and the secretspec-only `alchemy` script (wrapping would load twice and need the client secret in CI).
- **`deploy.yml`, with a secrets manager:**
  - **Permissions:** `id-token: write` on deploy and cleanup.
  - **Step env:** `INFISICAL_API_URL` and `INFISICAL_IDENTITY_ID` from Actions secrets, plus `GITHUB_TOKEN`. AWS still gets its role step.
  - **Preflight:** `alchemy provider check-env Infisical GitHub`, plus `AWS` for AWS.
- **`deploy.yml`, with `secrets: 'none'`:** unchanged.

### 7. Doctor

A new `alchemy-secrets` check, active when `alchemy.run.ts` exists and the repo has `.env.schema` or `secretspec.toml`. It fails when:
- `infra.infisicalProject` is unset;
- `alchemy.run.ts` lacks an Infisical source (`stageSecrets` or `Infisical.Secrets(`);
- or `stacks/github.ts` mentions `INFISICAL_CLIENT_SECRET`.

## Risks / Trade-offs

- **[A pinned preview disappears about a week after `main` moves past it.]**
  - **Effect:** a generated repo whose pin is older than that can't install from scratch, CI included, until `bunx shoemaker@latest sync` moves it.
  - **Mitigations:** the weekly update-versions release keeps shoemaker current, and the README tells idle repos to sync before deploying. The follow-up returns to npm as soon as a release ships the three APIs.
  - **This is the largest cost of the change.**
- [The client secret sits in a file in `~/.alchemy`] → Accepted by Ethan. The file is 0600 and outside every repo. The guard keeps it from going to the wrong host.
- [The guard depends on how alchemy stores profiles] → It reads through alchemy's own modules where it can. It is owned, so a layout change is fixed once in shoemaker and synced. A test covers the read.
- [The Cloudflare deploy token is readable by anyone with `viewer` on `prod`] → That is the CI identity and project members, who already deploy. Rotating it means deploying `stacks/github.ts` again.
- [A repository rename changes its `repository` claim] → Deploy `stacks/github.ts` again after renaming.
- [Sync rewrites the scripts and `deploy.yml` before the seeds change] → The changeset puts the seed edits in the same commit as the sync, and has `infra:github` deployed before the push. The doctor check catches a repo that stopped halfway.

## Migration Plan

The changeset's steps for a repo with alchemy and a secrets manager:

1. **Ethan:** run the profile command with universal auth and `--set apiBaseUrl=env:INFISICAL_DOMAIN`. Check that `alchemy profile show` lists the self-hosted URL. Give his identity rights to manage identities and secrets in the project.
2. **Ethan:** create the `/ci` folder in the project's `prod` environment (with `infra.ci` and Cloudflare).
3. Set `infra.infisicalProject` to the project's UUID and run `bunx shoemaker@latest sync`. Then, before committing:
   - make `alchemy.run.ts`'s `secrets` `stageSecrets` from `./stacks/infisical.ts`;
   - with `infra.ci`, replace `stacks/github.ts`'s credentials section with a freshly generated sample's.
4. **Ethan:** run `bun run infra:plan`, then `bun run infra:github` before pushing, so the identity, the Actions secrets and `/ci` exist before the new `deploy.yml` runs.
5. Push and watch the first deploy. `infra:github` already deleted the Actions secrets the old stack wrote (`INFISICAL_CLIENT_*`, `INFISICAL_DOMAIN`, and on Cloudflare `CLOUDFLARE_*`), because the new stack no longer declares them; only hand-added copies remain to delete.

Rollback: revert the commit and run `bun run infra:github` from the reverted tree, which writes the old Actions secrets back. The Infisical secrets in the new stack use their own logical IDs (`CiCloudflareApiToken`, `CiCloudflareAccountId`), so no ID changes resource type between the two versions.

## Open Questions

None. The OIDC binding was settled during implementation (Decision 4).
