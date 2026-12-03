# Design

## Context

See proposal.md (Why). Facts this design relies on, checked against the pinned alchemy build (`alchemyCommit` `970583f`):

- `@alchemy.run/cloudflare/src/Auth/OAuthScopes.ts` lists `account_api_tokens:create` ("Account API Token Provisioning", group "Account & Billing"). `OAUTH_SCOPE_TEMPLATES.basic` doesn't include it. `Auth/AuthProvider.ts` offers All Scopes (the default), Basic Scopes and Custom Scopes.
- `Zone/lookup.ts`: `resolveZoneId` calls `findZoneByName`, which lists zones (`zones.listZones`) and so needs Zone Read.
- `Workers/WorkerProvider.ts` attaches a custom domain with `workers.putDomain` and reads with `workers.listDomains`. Cloudflare's Custom Domains API needs zone-level Workers Routes Write, and the attach creates the hostname's DNS record. Zone rulesets (`rulesets.*`) are touched only for `domain.redirects` and `version.affinity`, which generated stacks never set.
- `ApiToken/Common.ts` (~line 40): an account-owned token must nest zone resources under the account resource.
- `stacks/github.ts` is a `seed`, so sync never rewrites it in existing repos.
- The lock (`engine/lock.ts`) stores a fingerprint and strategy per path, but not which app or app kind wrote a file. `plan.ts` `classify` skips a seed that exists, skips a seed the user deleted ("deleted by user"), and lists lock paths no longer generated as orphans that are left in place.
- The root tsconfig `include`s `**/*` and excludes the workspace roots, `tmp`, `dist` and `coverage`. tsc skips dot-folders and `node_modules` but ignores `.gitignore`. `effecttsgo` lint rules read the same program, so the 224 `duplicate-package` errors come from the tsconfig too.

## Goals / Non-Goals

**Goals:**
- A repo with an app `domain` and `infra.ci` deploys from CI on its first run.
- Changing an app's kind works with one `sync`, with no lock surgery.
- Local typecheck and lint failures caused by ignored clones are explained by doctor.

**Non-Goals:**
- Tailoring the account policy to the resources a repo uses (see Decision 2).
- Handling an app rename (a new name is a new app; the old one's files are orphans, as now).
- Moving Effect, Alchemy or Effect UI off preview builds (a separate change).

## Decisions

### 1. Wording of the Cloudflare login requirement

The comment in `stacks/github.ts` and README say: the profile running `infra:github` needs Cloudflare OAuth with "Account API Token Provisioning" (All Scopes, or Custom Scopes with it ticked) or an API token with API Tokens Write. To re-authorize, run `bunx alchemy profile edit --reconfigure Cloudflare`. Basic Scopes are named as the trap. The Global API Key mention goes; it works, but it isn't something to recommend. The archived `alchemy-github-stack` change keeps its text, since archives are history. The living spec never repeated the claim, so a new requirement states the correct one.

### 2. Zone policy only when a domain is bound; account policy unchanged

The second policy is emitted when `bindsDomain` (already in `generators/infra/alchemy.ts`, used for the Stack's `host` helper) is true for the config, under `cloudflareBody`:

```ts
{
  effect: 'allow',
  permissionGroups: ['Zone Read', 'Workers Routes Write', 'DNS Write'],
  resources: {
    [`com.cloudflare.api.account.${accountId}`]: {
      'com.cloudflare.api.account.zone.*': '*',
    },
  },
},
```

`ciDeploy` already limits `stacks/github.ts` to a Cloudflare repo, so "domain and `infra.deploy: 'cloudflare'`" reduces to `bindsDomain` inside the Cloudflare body. All zones of the account rather than one zone: the stack doesn't know the zone ID, and resolving it would need Zone Read at mint time plus a lookup per domain. Scoping to one zone is noted as a comment for those who want it.

Alternatives for the account policy:
- **Tailor it to the repo** (drop KV, R2, D1, Queues, Pages when no generator uses them). Rejected: resources added by hand to `alchemy.run.ts` are invisible to the generator, and a token missing a group fails the first CI deploy, which the old comment already warned about. The generated stack is a seed, so a repo trims it once by hand.
- **Keep the guide's list, explain each group** (chosen). A comment above the policy splits the groups into "every deploy" (Workers Scripts, Account Settings, Secrets Store for `Cloudflare.state()`'s token, Workers Tail) and "only with hand-added resources of that kind" (KV, R2, D1, Queues, Pages). `CLOUDFLARE_PERMISSIONS` becomes two arrays so the comment and the list can't drift.

Verification: e2e can only typecheck the stack (no `infra:*`). The `web` preset already has `domain: 'sample.dev'` and `infra.ci`, so its generated `stacks/github.ts` carries the zone policy and must typecheck against `ResourceScope`'s nested form. A unit test renders the stack with and without a domain. A real CI deploy is the only proof that the three groups suffice; the changeset says so.

### 3. App kind changes (chosen: lock the kind, replace untouched files)

Options considered:
- **A. Record each app's kind in the lock; on a kind change, replace untouched starter files and keep edited ones as conflicts.** Chosen. It stays scoped to the event that invalidates starter files, and uses the fingerprint the lock already keeps.
- **B. Refresh any untouched seed whose template changed.** Rejected: every upgrade would then rewrite starter files the user never edited but has come to rely on, which changes what a seed means.
- **C. Doctor only.** Rejected as the whole fix: it leaves the lock surgery to the user. Kept as part of A for a kind change that hasn't been synced yet.

Mechanics:
- `Lock` gains optional `apps: Record<name, kind>`. Older locks decode without it, and no app counts as changed. Sync writes it from the config each run.
- `generate`/`sync` compute `changedKinds`: apps whose config kind differs from the lock's, with their old kind. Files under `apps/<name>/` belong to that app.
- `classify`, for a seed under a changed app: missing on disk → `create` (bypassing "deleted by user"); disk fingerprint equals the lock's → `update`; otherwise `conflict` with reason `edited; <app> changed kind from <old> to <new>`, which `--force` turns into `update`.
- Orphans under a changed app (lock paths the new kind doesn't generate): untouched (`seed` or `owned`, fingerprint matches) → a new `remove` action, applied through the existing `removeFile` path, and the lock entry dropped. Edited → reported as orphans, as now, with the kind change in the reason.
- Doctor's `app-kinds` finding: config kind ≠ lock kind, with fix `run shoemaker sync`. It is reported where doctor already plans the repo (`commands/doctor.ts`), because doctor checks see the repo but not the config.

### 4. Ignored TypeScript folders (chosen: detect in doctor and adopt)

Options considered:
- **A. `adopt` and `doctor` detect gitignored folders with TypeScript outside `.external/` and say to move them.** Chosen. Generated configs stay independent of `.gitignore`, and `.external/` stays the one convention.
- **B. Derive root tsconfig `exclude` and oxlint ignores from `.gitignore`.** Rejected: `.gitignore` globs and negations don't map exactly onto tsconfig `exclude`, and every `.gitignore` edit would show as config drift.
- **C. Both.** Rejected for the same reasons as B.

Mechanics: a doctor check `ignored-sources` runs `git ls-files --others --ignored --exclude-standard --directory` from the repo root. That gives git's own reading of every ignore rule, as whole directories where a directory is ignored. It keeps the directories that hold a `.ts`/`.tsx`/`.mts`/`.cts` file and drops those under `.external/`, `node_modules`, a dot-folder, or a `dist`/`tmp`/`coverage`/`build` segment. Each one becomes a finding naming the folder, with the fix "move it into `.external/`". Outside a git repo the check returns no findings. `adopt` runs this one check after its sync and prints any findings.

## Risks / Trade-offs

- [The three zone groups may be incomplete; only a real CI deploy proves them] → The changeset tells existing repos what to add, and to watch the first CI deploy. If one fails, the error names the group to add.
- [All-zones scope grants more than the app's zone] → The comment shows how to scope it to one zone ID.
- [Removing untouched old-kind files surprises someone who kept them on purpose] → Only files whose content still matches what shoemaker wrote are removed. Sync prints each removal, and git has them.
- [`git ls-files --ignored --directory` is slow in huge ignored trees] → It lists directories, not their contents, so the TypeScript probe only globs inside the reported folders.

## Migration Plan

Existing repos receive the new lock field, kind-change handling and doctor checks on their next sync. `stacks/github.ts` is a seed, so the changeset carries numbered steps: replace the login comment, add the zone policy when an app has a `domain`, then run `bun run infra:github` from a workstation so the token gets the new policy (whether alchemy updates the token or replaces it, the stack writes its current value to the same Infisical folder or Actions secret). Rollback: revert the package. An older shoemaker decodes a lock with `apps` (Effect Schema strips unknown keys by default) and writes it back without the key, which is the pre-change state.
