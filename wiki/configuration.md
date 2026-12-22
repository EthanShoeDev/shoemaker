---
title: Configuration
description: Every option in shoemaker.config.ts, what it changes in the repo, and what it needs.
order: 5
sources: packages/cli/src/config/schema.ts
verified: e1495f2d4f50b1b3719f8919f4a5f504be6994db
---

# Configuration

`shoemaker.config.ts` holds a repo's choices. `init` writes it, and `sync`
renders the repo from it. An option that doesn't fit the others fails the load
with a message naming what it needs.

```ts
import { defineConfig } from 'shoemaker/config';

export default defineConfig({
  name: 'my-app',
  scope: 'my-app',
  description: 'What it does',
  apps: [
    { name: 'web', kind: 'tanstack-start', api: 'api' },
    { name: 'api', kind: 'effect-api' },
  ],
  packages: [{ name: 'frontend', kind: 'frontend', api: 'api' }],
  taskRunner: 'turbo',
  secrets: 'none',
  infra: { kind: 'none' },
  ci: 'github',
  features: { changesets: false, agents: true, vscode: true },
  nixPackages: [],
  unmanaged: [],
});
```

## The repo

| Option | Values | What it does |
| --- | --- | --- |
| `name`, `scope`, `description` | | The root package's name, the workspaces' npm scope (without `@`), and the description. |
| `taskRunner` | `turbo`, `nx` | Runs the workspaces' tasks. |
| `testRunner` | `vitest` (default), `bun` | `bun` is for a repo of libraries only: `bun test` in each package, and no vitest. |
| `ci` | `github`, `none` | The CI workflow, run in the Nix dev shell. |
| `nixPackages` | nixpkgs names | Added to the dev shell, and so to CI. |
| `ignore` | globs | Paths oxlint, oxfmt, knip and jscpd all skip. |
| `checks` | `{ check, fix?, inputs? }` | Root scripts of your own that `lint:check` and `lint` also run. `fix` replaces `check` in `lint`. `inputs` key the cache; a check without them is never cached. |
| `versions` | `{ package: version }` | Pins a package to a version or URL in place of shoemaker's. |
| `unmanaged` | paths | Files sync must never write. |

## Apps

Each app has a `name` and a `kind`. Changing the `kind` swaps its starter files
on the next sync, and the ones you edited become conflicts.

| `kind` | What it is |
| --- | --- |
| `tanstack-start` | A React site. `api` names an `effect-api` app it serves at `/api` and deploys with itself. |
| `effect-ui` | A web app on Effect UI, server-rendered by default. |
| `expo` | A React Native app, styled with [Uniwind](https://uniwind.dev). |
| `effect-ui-native` | A mobile app on Effect UI, with no React. It needs an Expo development client, not Expo Go. |
| `effect-api` | An HTTP API. Its contract is its own package, `<name>-contract`, so any app can call it. |
| `effect-cli` | A command-line program. |

| Option | For | What it does |
| --- | --- | --- |
| `rendering` | `effect-ui` | `ssr` (default) prerenders the paths `src/entry.server.ts` lists and renders the rest on request; on AWS the rest are 404s. `spa` renders only in the browser. |
| `domain` | `effect-ui` | The origin pages prerender on and, on Cloudflare, the custom domain. Stages other than `prod` get `<stage>.<domain>`. |
| `runtime` | `effect-api` | `bun` for a Bun server only, `worker` for a Cloudflare Worker only. Unset, it is a Bun server, and also a Worker in a repo that deploys to Cloudflare. |
| `androidRelease` | `expo`, `effect-ui-native` | `{ package: 'dev.example.app' }` ships each release as a signed APK on GitHub, which [Obtainium](https://obtainium.imranr.dev) installs and updates. Needs `features.changesets` and `ci: 'github'`. The app's README covers the upload key. |

A repo with two or more apps styled with Tailwind also gets `packages/theme`:
one `tokens.css` with the light and dark colors, imported by every app.

With a mobile app, `nix develop .#android` adds the Android SDK, NDK and JDK.

## Packages

| `kind` | What it is |
| --- | --- |
| `library` | A plain TypeScript package. |
| `frontend` | An API's endpoints as Effect atoms, with no UI, for every frontend to share. `api` names the `effect-api` app. |

## Features

| Option | What it adds |
| --- | --- |
| `features.changesets` | Versioning and changelogs with changesets. |
| `features.agents` | AGENTS.md and the [agent skills](./agent-tooling.md#skills). |
| `features.agentToolingSync` | MCP servers and skills [shared by every harness](./agent-tooling.md). |
| `features.openspec` | `openspec/`, the pinned [OpenSpec](https://github.com/Fission-AI/OpenSpec) CLI and its skills. |
| `features.vscode` | Editor settings and extension recommendations. |
| `skills` | Turns a skill off or on: `{ 'catch-up': false, 'api-design': true }`. |

## Infrastructure and secrets

`secrets: 'infisical'` needs `infra.kind: 'alchemy'`; [Secrets and
state](./secrets.md) says which state store it takes. The rest is in
[Deploys](./deploys.md).

| Option | Values | What it does |
| --- | --- | --- |
| `secrets` | `infisical`, `none` | Loads secrets from a self-hosted Infisical. |
| `infra.kind` | `alchemy`, `none` | `alchemy` adds the stack; the options below need it. |
| `infra.deploy` | `cloudflare`, `aws`, `none` | Where the apps deploy. `none` keeps a stack for resources you add. |
| `infra.state` | `local`, `cloudflare`, `aws`, `postgres` | Where Alchemy keeps its state. |
| `infra.providers` | `aws`, `cloudflare`, `github` | More providers for the stack to register. |
| `infra.profile` | a profile name | The Alchemy profile every stack must run under. |
| `infra.infisicalProject` | a slug or UUID | The Infisical project. A slug is created for you by `infra:github`; a UUID is a project you made. |
| `infra.ci` | `{ repository, forge?, previews? }` | Deploys from CI. `forge` is `github` (default) or `gitea`; `previews` is on by default. |
| `infra.scripts` | `false` | Writes no `infra:*` scripts, for a repo that names its own stages. |
| `infra.agentsMayRun` | `true` | Lets coding agents run Alchemy's dev, plan and deploy without asking, but never a destroy. |

## Wiki

`wiki` adds pages like these to the repo, with the scripts, checks and agent
skill of [`shoemaker-wiki`](../packages/wiki/README.md). `hosting: 'local'`
only builds and previews the site. `cloudflare` also deploys it with the
stack:

```ts title="shoemaker.config.ts"
wiki: { hosting: 'cloudflare', visibility: 'private', domain: 'wiki.example.com' },
```

A hosted wiki is `private` unless set to `public`: only the emails in the
`WIKI_ALLOWED_EMAILS` secret can open it. In a public repo the pages are
public on GitHub either way.

## Conventions the checks enforce

- **Every TypeScript file is typechecked.** `ts-coverage:check` fails on a
  tracked file no tsconfig includes. Put reference clones in `.external/`,
  which the compiler and oxlint skip.
- **Effect is imported from its barrels under its own names**:
  `import { Array, Effect } from 'effect'`, with `globalThis.Array` for the
  native one. A package can choose one import per module instead, with
  `namespaceImportPackages` in its tsconfig.
- **One version per family.** Every `@effect/*` package follows `effect`, and
  every Alchemy and `@distilled.cloud/*` package follows `alchemy`, including
  ones you add. `effect-versions:check` finds the ones that fell behind, and
  `shoemaker check effect-versions --fix` moves their catalog pins.
