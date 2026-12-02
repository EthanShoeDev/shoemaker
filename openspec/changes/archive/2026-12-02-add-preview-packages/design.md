# Design

## Context

See proposal.md for motivation and the two specs for behavior.

Checked in source (`@alchemy.run/pkg` at npm `2.0.0-beta.87` and its README on `main`, 2026-12-01):

- `PkgRegistry` is one call in a Stack. It declares a Worker, an R2 bucket, a D1 index and a KV cache, and takes a GitHub App's id and private key, the repositories allowed to publish, a `ttl`, `keepLatest` branches and a `maxPackageSize`. The App needs `checks: write`, `pull_requests: write` and `actions: read`.
- A publication is a GitHub Actions run. The job uploads its manifest as an artifact named `pkg-manifest-<sha256 of the manifest>`, which only the job's runtime token can do, and the registry reads it back through the GitHub API. The workflow needs no secret. Fork runs get only `pr:<number>:<short-sha>`.
- `pkg pack` runs `pnpm pack` for each package, then rewrites dependencies on other packed packages to their content URLs (`https://<registry>/<name>/-/<sha256>.tgz`) and repacks reproducibly. `pkg publish` reads only the directory and its `pkg-manifest.json` (schema exported as `@alchemy.run/pkg/Manifest`), and uploads what the registry lacks.
- Tags: `<sha>`, `<short-sha>`, `branch:<name>`, `pr:<n>`, `pr:<n>:<short-sha>`. `GET /<name>/<tag>` redirects to the content URL.

This repo:

- Bun only. Publishable packages are every workspace package not marked private (`scripts/lib/packages.ts`). Each swaps `publishConfig.exports` in on `prepack` (`scripts/publish-manifest.ts`), and several use `catalog:` specs, which only Bun resolves from the root `package.json`. `scripts/lib/pack-local.ts` already builds and packs them all with `bun pm pack` for the e2e test.
- A full set packs to about 0.9 MB (the CLI 0.52 MB, the largest). `main` took 55 commits in November.
- CI's only secret is `RELEASE_TOKEN`, a fine-grained personal access token for the release and update-versions workflows. GitHub has no API to create one, so `@alchemy.run/github` can store it as an Actions secret but not mint it.
- No Alchemy stack yet. Generated repos' stacks read Infisical through `@alchemy.run/infisical` behind a guard that refuses any host but `INFISICAL_DOMAIN` (`packages/cli/src/generators/infra/infisical.ts`, spec `alchemy-secrets`). The root tsconfig, `oxlint:check` script, knip entries and root task inputs cover `*.ts` and `scripts/**` only.

## Goals / Non-Goals

**Goals:** preview builds that install exactly like a release; secrets that exist only in Infisical and GitHub; the registry's standing cost at about zero.

**Non-Goals:** previews of generated repos' packages; a hosted registry for other people's repositories; changing how npm releases happen.

## Decisions

### 1. Alchemy's registry, unchanged

`alchemy.run.ts` yields `PkgRegistry('Pkg', { worker: { domain: 'shoemaker-pkg.ethanshoe.dev' }, policy: { repos: ['EthanShoeDev/shoemaker'], ttl: one week, keepLatest: ['main'], maxPackageSize: 10 MB } })`, with the App credentials read through `Config` from the environment. The Worker, storage and cleanup are Alchemy's, so fixes arrive with an Alchemy bump.

*Alternatives.* [pkg.pr.new](https://pkg.pr.new): nothing to deploy, but a third party holds the builds and sets their retention. A registry of our own: Alchemy's already verifies runs and deduplicates by content.

### 2. Bun packs, `pkg publish` uploads

`scripts/pack-preview.ts` builds every publishable package (one turbo run, as `pack-local` does), packs each with `bun pm pack` in dependency order, then for each tarball:

1. rewrites `dependencies`, `peerDependencies` and `optionalDependencies` on another package of this repo to that package's content URL on the registry;
2. repacks with sorted entries, fixed times and modes, and a fixed gzip level, so the same source gives the same bytes;
3. records name, version, directory, group, file, SHA-256 and size.

It writes `.pkg/pkg-manifest.json` with the run's head commit, validated against `@alchemy.run/pkg/Manifest`, and prints the artifact name for the workflow. Then `bunx pkg publish --dir .pkg` uploads. Every package is published on every run (spec "Pull requests publish every package"): unchanged builds keep their address and are stored once, and choosing what changed would be a second dependency graph to maintain.

*Alternative.* Teaching `pkg pack` a package manager option: an upstream change to wait for. If it lands, this script can go.

### 3. The workflow

`.github/workflows/preview.yml` runs on pushes to `main` and on pull requests, with `contents: read` and no secrets. The setup action, then `bun scripts/pack-preview.ts`, then `actions/upload-artifact` for the manifest (a separate step, since only an action gets the runtime token), then `bunx pkg publish`. On a pull request it checks out the head commit, not the merge commit, as the registry requires.

A fork pull request's workflow file can be anything, so the registry's own checks are what limit it: only `pr:<n>:<short-sha>` tags, 10 MB a tarball, and expiry. On top of that, Ethan sets the repository to require approval for every outside contributor's workflow runs (spec "Publishing cannot grow without limit"). No Alchemy resource manages that setting, so the README lists it with the other manual steps.

### 4. Two stacks, deployed by hand

- `alchemy.run.ts`: the registry, stage `prod`.
- `stacks/github.ts`: Actions secrets of `EthanShoeDev/shoemaker`, and the `PKG_REGISTRY_READY` variable, stage `prod`. The secret names live in `stacks/actions-secrets.ts`, which the stack and the check both import; importing the stack itself would run the account guard.

Both call `refuseOtherAccounts()` from `alchemy.account.ts`, the same guard bim-as-code uses (personal profile only), and keep state with `Cloudflare.state()`. Scripts: `infra:plan` and `infra:deploy` for the registry, `infra:github` for the GitHub stack, each running alchemy directly at stage `prod`. No workflow deploys either: the registry changes rarely, and CI would need a Cloudflare token for nothing else.

`scripts/check-actions-secrets.ts` compares every `secrets.<NAME>` in `.github/workflows` (less `GITHUB_TOKEN`) with that list, and runs in `lint:check:root` (spec "Actions secrets are declared in code").

### 5. Secrets from Infisical, read by alchemy

Both stacks read `GH_APP_ID`, `GH_APP_PRIVATE_KEY` and `RELEASE_TOKEN` through `Config`, from a `shoemaker` project in Ethan's Infisical, environment `prod`, the way generated repos' stacks do: `Infisical.Secrets` from `@alchemy.run/infisical`, with alchemy logging in from the developer's alchemy profile. The first `secrets` entry is `stacks/infisical-guard.ts`, the generator's guard, which fails before anything is sent unless the profile's Infisical API URL is `INFISICAL_DOMAIN`. A test holds it to the generator's `guardSource`, so a fix there reaches this repo. `stacks/infisical.ts` names the project by its slug, `shoemaker`, and the sources. A third stack, `stacks/infisical-project.ts` (`bun run infra:infisical`, deployed first), creates the project with `shoemaker-alchemy`'s `Infisical.Project` (Alchemy has none yet: alchemy-run/alchemy#2206); its creator, the profile's identity, becomes the project's admin, so nobody grants access by hand. No `.env.schema` and no varlock: the `infra:*` scripts run alchemy directly, and nothing in the repo holds a credential or the instance's address. The App credentials reach the Worker only as its bindings; CI never sees them.

*Alternative.* varlock with `@varlock/infisical-plugin` and the identity in the shell, as first planned: a second way to reach Infisical beside the one generated repos use.

### 6. Standing cost

Measured against Cloudflare's included amounts, not a guess at the bill:

| Use | At this repo's rate | Included |
| --- | --- | --- |
| R2 storage | about 0.9 MB a publication, deduplicated, alive a week: well under 0.1 GB | 10 GB-month |
| R2 writes | about 10 a publication, a few hundred publications a month | 1 million class A a month |
| D1 | one row per package and tag | 5 GB, 5 million reads a day |
| Workers | installs and publishes, plus 24 cron runs a day | 100,000 requests a day |

With no pushes it runs only the hourly sweep. The size limit and expiry bound what a fork can store before Ethan's approval stops it.

### 7. Root tooling covers `stacks/`

The root tsconfig includes `stacks/**/*.ts`, the root `oxlint:check`/`oxlint:fix` scripts lint `stacks`, knip lists the stacks as entries, and the root typecheck and oxlint task inputs include `stacks/**` (spec "Stack code is checked like the rest").

## Risks / Trade-offs

- [The registry runs Alchemy `main`'s preview while the repo pins it] → It deploys from the pinned commit like the rest. Moving to the release is the same catalog change as for every other Alchemy package.
- [Peers rewritten to content URLs] → A project must take `shoemaker-admin` and `shoemaker-edgehog` from the same commit. The README says to pin all `shoemaker-*` packages together.
- [`shoemaker sync` in a repo pinned to previews] → Checked on a generated `minimal` sample (task 4.2). A `shoemaker-*` catalog entry changed to a preview URL is drift: `sync --check` fails, and `sync` will not overwrite it without `--force`. The same pins in root `overrides` survive `sync` and pass `sync --check` and `doctor`, because `sync` merges the root `package.json` and writes no `shoemaker-*` override. So the README pins through `overrides` and leaves the catalog's npm ranges as they are.
- [`bun pm pack` output is not byte-stable] → The script repacks; a test packs twice and compares bytes.
- [The GitHub App's key leaks] → It can only write check runs and comments and read Actions on this one repository. Rotate it in Infisical and redeploy.

## Migration Plan

1. Merge with both stacks undeployed; nothing runs yet. The preview workflow fails until the registry exists, so it starts with `if: vars.PKG_REGISTRY_READY == 'true'`, a variable the GitHub stack sets, and is skipped until then.
2. Ethan: create the GitHub App and install it on `EthanShoeDev/shoemaker`; `bun run infra:infisical`, then add `GH_APP_ID`, `GH_APP_PRIVATE_KEY` and `RELEASE_TOKEN` to the project's `prod`; require approval for outside contributors' workflows.
3. Ethan: `bun run infra:deploy`, then `bun run infra:github`. The next push to `main` publishes.
4. Rollback: `infra:destroy` removes the registry; projects pinned to it fail to install until they move back to npm versions.

## Open Questions

- The `ttl` and size limit are first guesses; changing either needs no change to the specs' shape.
