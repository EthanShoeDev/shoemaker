# Proposal

## Why

Moving a repo with an Effect UI site on a custom domain to shoemaker 0.2.13, with Cloudflare deploys and `infra.ci`, hit four problems. `stacks/github.ts` and README give the wrong reason `infra:github` fails on OAuth. The CI deploy token it mints can't deploy an app that has a `domain`. Changing an app's kind leaves the old kind's starter files, and the only way out was hand-editing the lock. Gitignored reference clones outside `.external/` break the root typecheck and lint locally while CI stays green.

## What Changes

- **Auth wording.** Cloudflare OAuth can mint tokens. It needs the "Account API Token Provisioning" scope (`account_api_tokens:create`), which alchemy's **Basic** scope template leaves out. The comment in every generated `stacks/github.ts` and README now say the profile that runs `infra:github` needs OAuth with that scope (All Scopes, or Custom with it ticked) or an API token with API Tokens Write. They also say how to re-authorize: `bunx alchemy profile edit --reconfigure Cloudflare`.
- **Zone policy on the CI token.** When the repo deploys to Cloudflare and some app sets `domain`, the minted token gets a second policy: `Zone Read`, `Workers Routes Write` and `DNS Write` on every zone of the account, nested under the account resource as account-owned tokens require. Without it the first CI deploy can't resolve the zone or attach the Worker's custom domain. Repos without a domain get the same single policy as before.
- **The account policy documents itself.** It keeps alchemy's CI-guide groups, and the generated stack now says which ones a plain Worker site needs (Workers Scripts, Account Settings, Secrets Store, Workers Tail) and which only resources added by hand need (KV, R2, D1, Queues, Pages).
- **App kind changes.** The lock records each app's kind. When `sync` sees an app whose kind differs from the locked one, it replaces that app's starter files that are still as shoemaker wrote them and removes the old kind's untouched starter files the new kind doesn't generate. It reports edited ones as conflicts, which `--force` replaces. Doctor flags an app whose config kind differs from the lock's.
- **Ignored TypeScript outside `.external/`.** `adopt` and `doctor` find gitignored folders that hold TypeScript, outside `.external/` and the usual build-output folders, and say to move them into `.external/`. The root tsconfig and lint scope stay as they are.
- A `patch` changeset with numbered steps for existing repos, because `stacks/github.ts` is a starter file that sync never rewrites.

Moving Effect to 4.2.0, Alchemy to npm and Effect UI to npm is a separate change.

## Capabilities

### New Capabilities

- `starter-files`: how sync writes, keeps and replaces the starter files it hands over to the repo, including when an app's kind changes.

### Modified Capabilities

- `alchemy-deploy`: new requirements: the Cloudflare deploy token covers custom domains when an app has one, the stack states the Cloudflare login it needs, and it explains the token's groups.
- `typescript-coverage`: doctor and adopt detect gitignored TypeScript folders outside `.external/` that the root typecheck and lint would pick up.

## Impact

- `packages/cli/src/generators/infra/github-stack.ts` (policies, comments), using `bindsDomain` from `generators/infra/alchemy.ts`.
- `packages/cli/src/engine/lock.ts`, `plan.ts`, `sync.ts`, `report.ts` (app kinds in the lock, kind-change classification).
- `packages/cli/src/doctor/` (kind-mismatch and ignored-sources checks), `packages/cli/src/commands/adopt.ts`.
- `packages/cli/test/` (unit tests, the `web` preset's e2e covers the zone policy).
- README.md, `.changeset/`.
- No requirement overlaps `fix-host-adoption-gaps`, which modifies "Credentials stack for Cloudflare"; this change only adds requirements beside it.
