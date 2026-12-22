---
title: Releases and previews
description: How a change becomes an npm release, how every push and pull request gets installable preview builds, and how to install one.
order: 4
sources: .github/workflows/release.yml, .github/workflows/preview.yml, .changeset/config.json, scripts/release.ts, scripts/share-changelog-notes.ts, scripts/pack-preview.ts, alchemy.run.ts
verified: f3ee33bb027768095505c4c4adeacf09ba4fea92
---

# Releases and previews

A change ships two ways. Every push to `main` and every pull request
publishes **preview builds** of every package, installable within minutes
and gone after a week. A **release** puts new versions on npm, when the
"version packages" pull request is merged.

## Releases

Every pull request that changes a package adds a changeset
(`bun run changeset`), `patch` unless a bigger bump is asked for. It says
what changed for someone upgrading, and when sync can't carry a change to an
existing repo, the numbered steps a coding agent follows there.

```mermaid
sequenceDiagram
  participant Dev as pull request
  participant Main as main
  participant Action as release.yml
  participant NPM as npm
  Dev->>Main: merge, with a changeset
  Main->>Action: push
  Action->>Main: open or update "version packages"
  Dev->>Main: merge "version packages"
  Main->>Action: push
  Action->>NPM: publish each version npm lacks
  Action->>Main: push tags and GitHub releases
```

- **Two version groups.** Packages in a group always share one version, so
  a repo never mixes a CLI from one release with configs from another:

  ::::Cards
  :::Card{title="With the CLI" icon="terminal"}
  `shoemaker`, the four configs, `shoemaker-oxlint-plugins`,
  `shoemaker-alchemy` and `shoemaker-wiki`: what sync installs and wires.
  :::
  :::Card{title="Products" icon="package"}
  `shoemaker-admin`, `shoemaker-board` and `shoemaker-edgehog`: libraries a
  project wires by hand, released on their own cadence.
  :::
  ::::

- **Bun packs, npm publishes.** npm can't resolve `catalog:` and
  `workspace:` specs, so [`scripts/release.ts`](../scripts/release.ts) packs
  each package with Bun and publishes the tarball, in dependency order
  through turbo. It publishes only versions npm doesn't have yet, so a rerun
  is harmless.
- **Shared notes appear once.** Changesets copies a changeset into the
  changelog of every package it lists, and from there into the version pull
  request and the GitHub releases. `bun run changeset:version` keeps the text
  in `shoemaker`'s changelog (or the first package's, when `shoemaker` isn't
  listed) and leaves the first sentence and a link in the others
  ([`scripts/share-changelog-notes.ts`](../scripts/share-changelog-notes.ts)).
  Start a changeset with a sentence that stands on its own.
- **No npm token.** CI publishes through npm's trusted publishing, from
  this repo's `release.yml` only. The version pull request is pushed with a
  fine-grained token (`RELEASE_TOKEN`), because GitHub holds CI on a pull
  request its own bot pushed.

:::Aside{type="caution" title="A new package is published once by hand"}
Trusted publishing can't create a package. Publish its first version from
outside the repo, trust `release.yml` for it, and let CI publish within two
days, or the trust expires. The commands are at the top of
[`scripts/release.ts`](../scripts/release.ts).
:::

## Preview builds

Waiting for a release to try a change in another repo is slow, and a
release can't be taken back. So every push to `main` and every pull request
publishes installable builds to a registry of this repo's own, at
`https://shoemaker-pkg.ethanshoe.dev`.

```mermaid
sequenceDiagram
  participant Run as preview.yml
  participant Reg as preview registry
  participant GH as GitHub API
  Run->>Run: pack every package reproducibly
  Run->>Run: upload the manifest as a run artifact
  Run->>Reg: pkg publish
  Reg->>GH: read that run's artifact
  GH-->>Reg: the manifest
  Reg->>Reg: store by SHA-256, move tags
  Reg->>GH: comment the links on the pull request
```

- **The workflow holds no secrets.** It proves which run it is by uploading
  the manifest as an artifact of its own run, which only that run can do;
  the registry reads it back through the GitHub API. So a fork's pull
  request publishes the same way, once its run is approved.
- **Reproducible tarballs.**
  [`scripts/pack-preview.ts`](../scripts/pack-preview.ts) repacks each
  tarball with sorted entries, fixed times and a fixed gzip level, so the
  same source gives the same bytes, and a package that didn't change keeps
  its address. A dependency on another package of this repo is rewritten to
  that package's address in the same publication.
- **Every package, every time.** Choosing what changed would be a second
  dependency graph to keep right; unchanged builds are stored once anyway.

### Tags and how long builds last

| Tag | Points at | Lasts |
| --- | --- | --- |
| `<sha>`, `<short-sha>` | that commit's build | as long as the build |
| `branch:main` | the newest build of `main` | always |
| `pr:<number>` | the pull request's newest build | while it is open, then a week |
| `pr:<number>:<short-sha>` | one push to the pull request | while it is open, then a week |

A build of `main` lasts a week after a newer push. A fork's pull request
gets only `pr:<number>:<short-sha>`, and a tarball over 10 MB is refused.

### Installing a preview

A tag redirects to `/<package>/-/<sha256>.tgz`, the build's content address,
which never changes what it serves. Pin that, never the tag:

```sh
curl -sI https://shoemaker-pkg.ethanshoe.dev/shoemaker-admin/pr:42 | grep -i '^location'
```

::::Tabs{syncKey="preview-pin"}
:::Tab{label="A repo shoemaker syncs" icon="package"}
Put it in `versions` in `shoemaker.config.ts`, and sync writes it into the
catalog:

```ts title="shoemaker.config.ts"
versions: {
  'shoemaker-admin': 'https://shoemaker-pkg.ethanshoe.dev/shoemaker-admin/-/<sha256>.tgz',
},
```
:::
:::Tab{label="Any repo" icon="code"}
Pin it in the root `package.json`'s `overrides`, then `bun install`:

```jsonc title="package.json"
"overrides": {
  "shoemaker-admin": "https://shoemaker-pkg.ethanshoe.dev/shoemaker-admin/-/<sha256>.tgz"
}
```
:::
::::

:::Aside{type="tip" title="Pin every package from one tag"}
Packages of one publication depend on each other's builds, such as
`shoemaker-edgehog`'s peer on `shoemaker-admin`. Pinning two tags installs
two copies.
:::

## The registry itself

The registry is Alchemy's package registry, declared in
[`alchemy.run.ts`](../alchemy.run.ts): a Cloudflare Worker, an R2 bucket for
the tarballs, a D1 database for the tags and a KV namespace. At this repo's
rate it stays within the Workers plan's included amounts, and with no pushes
only its hourly expiry sweep runs. It is deployed by hand at stage `prod`, never from CI:
it changes rarely, and CI would need a Cloudflare token for nothing else.
The preview workflow stays off until `infra/github.run.ts` sets
`PKG_REGISTRY_READY`, after the registry is deployed.

`bun run pack:preview` packs what the workflow publishes into `.pkg/`, to
inspect it locally.

### Setting it up

Three stacks, all under the `personal` Alchemy profile:
`infra/infisical-project.run.ts` (the Infisical project the other two read),
`alchemy.run.ts` (the registry) and `infra/github.run.ts` (this repository's
Actions secrets and variables). Once:

1. Create a GitHub App with Checks and Pull requests write and Actions read,
   and install it on this repository.
2. With `INFISICAL_DOMAIN` set, add the logins to the `personal` profile:
   Cloudflare, GitHub
   (`alchemy profile edit --profile personal --add GitHub --config infra/github.run.ts`)
   and Infisical (the command in
   [`infra/infisical.ts`](../infra/infisical.ts)), whose identity needs
   permission to create projects.
3. Run `bun run infra:infisical` to create the project, then add
   `GH_APP_ID`, `GH_APP_PRIVATE_KEY` and `RELEASE_TOKEN` to its `prod`
   environment.
4. In the repository's Actions settings, require approval for workflow runs
   from all outside collaborators.

Then deploy the registry before the secrets, since the variable turns the
workflow on:

```sh
bun run infra:plan     # what the registry deploy would change
bun run infra:deploy
bun run infra:github   # again whenever a value changes in Infisical
```

Every secret a workflow reads is listed in
[`infra/actions-secrets.ts`](../infra/actions-secrets.ts);
`bun run actions-secrets:check` fails on one that isn't. `bun run
infra:destroy` removes the registry, and repos pinned to its builds then fail
to install until they go back to npm versions.

The requirements are in
[the preview packages spec](../openspec/specs/preview-packages/spec.md).
