# shoemaker

[![npm version](https://img.shields.io/npm/v/shoemaker)](https://www.npmjs.com/package/shoemaker)
[![npm downloads](https://img.shields.io/npm/dm/shoemaker)](https://www.npmjs.com/package/shoemaker)
[![CI](https://img.shields.io/github/actions/workflow/status/EthanShoeDev/shoemaker/ci.yml?branch=main&label=CI)](https://github.com/EthanShoeDev/shoemaker/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/shoemaker)](https://www.npmjs.com/package/shoemaker)

Scaffold a Bun + Effect monorepo with strict tooling already wired up, then keep
it current as that tooling evolves.

```sh
bunx shoemaker init my-app
```

A short wizard asks what you're building. Everything else is decided for you,
configured, and passing on the first commit. The defaults are opinionated:
they're the setup I use for my own repos.

## What you get

- **Apps**: TanStack Start, Effect UI (web and mobile), Expo, Effect APIs and
  CLIs, and library packages.
- **Tooling**: Effect 4, strict TypeScript, oxlint with every rule at error,
  oxfmt, knip, jscpd and vitest, run by turbo or nx.
- **Environment**: a Nix dev shell, and GitHub Actions CI that runs in it.
- **Infrastructure**, optional: [Alchemy](https://alchemy.run) stacks for
  Cloudflare or AWS, with a preview deploy per pull request.
- **Secrets**, optional: typed definitions in code, values in a self-hosted
  Infisical, and no dotenv files.
- **Coding agents**: an AGENTS.md, skills, and one set of MCP servers shared by
  Claude Code, Codex and Antigravity.
- **Extras**: changesets, signed Android releases, OpenSpec and a project wiki.

## Commands

| Command | What it does |
|---|---|
| `init [dir]` | Scaffold a new repo. Every wizard question is also a flag; `--yes` takes the defaults. |
| `sync` | Re-render the repo from `shoemaker.config.ts`. |
| `add app expo mobile` | Add an app or package, then sync. |
| `adopt <dir>` | Bring an existing repo under shoemaker. |
| `doctor <dir>` | Audit any repo against the current defaults. |
| `check <name>` | Run a repo checker (`catalog`, `effect-versions`, ...). |

`bunx shoemaker <command> --help` lists the flags.

## Stay up to date

Your choices live in `shoemaker.config.ts`. When shoemaker's defaults change,
bump it and sync:

```sh
bunx shoemaker sync --dry-run   # preview the diff
bunx shoemaker sync
```

Sync never overwrites your edits: a file you changed is reported as a conflict,
and `--force <glob>` takes the generated version. It won't run on a dirty git
tree, so git is always your undo.

## Documentation

- [Configuration](wiki/configuration.md): every option in `shoemaker.config.ts`.
- [Secrets and state](wiki/secrets.md): defining, setting and reading secrets,
  and choosing a state store.
- [Deploys](wiki/deploys.md): stages, Alchemy profiles, and deploying from CI.
- [Agent tooling](wiki/agent-tooling.md): shared MCP servers and skills.
- [How sync works](wiki/how-sync-works.md): what it owns, and how it resolves
  conflicts.
- [Releases and previews](wiki/releases.md): installing a build of any commit or
  pull request.

### Importing a server or skill

A server or skill added through a harness is overwritten by the next
`bun run agents:sync`. [Import it first](wiki/agent-tooling.md#importing-a-server-or-skill).

## Packages

Each one also works without the CLI.

| Package | Version | What it is |
|---|---|---|
| [`shoemaker-oxlint-config`](packages/oxlint-config/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-oxlint-config?label=)](https://www.npmjs.com/package/shoemaker-oxlint-config) | The oxlint config |
| [`shoemaker-oxlint-plugins`](packages/oxlint-plugins/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-oxlint-plugins?label=)](https://www.npmjs.com/package/shoemaker-oxlint-plugins) | The custom lint rules it runs |
| [`shoemaker-oxfmt-config`](packages/oxfmt-config/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-oxfmt-config?label=)](https://www.npmjs.com/package/shoemaker-oxfmt-config) | The oxfmt config |
| [`shoemaker-typescript-config`](packages/typescript-config) | [![npm](https://img.shields.io/npm/v/shoemaker-typescript-config?label=)](https://www.npmjs.com/package/shoemaker-typescript-config) | The base tsconfig: extend `shoemaker-typescript-config/tsconfig.base.json` |
| [`shoemaker-knip-config`](packages/knip-config/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-knip-config?label=)](https://www.npmjs.com/package/shoemaker-knip-config) | The knip config |
| [`shoemaker-alchemy`](packages/alchemy/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-alchemy?label=)](https://www.npmjs.com/package/shoemaker-alchemy) | Alchemy resources upstream doesn't ship yet, and the secrets tools |
| [`shoemaker-wiki`](packages/wiki/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-wiki?label=)](https://www.npmjs.com/package/shoemaker-wiki) | A project wiki of checked Markdown pages, rendered as a site |
| [`shoemaker-admin`](packages/admin/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-admin?label=)](https://www.npmjs.com/package/shoemaker-admin) | The core of an admin panel, without UI: access checks, audit log, user management |
| [`shoemaker-edgehog`](packages/edgehog/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-edgehog?label=)](https://www.npmjs.com/package/shoemaker-edgehog) | Feature flags through OpenFeature, evaluated in process |
| [`shoemaker-board`](packages/board/README.md) | [![npm](https://img.shields.io/npm/v/shoemaker-board?label=)](https://www.npmjs.com/package/shoemaker-board) | A board where people and agents claim and hand on work |

## Contributing

```sh
direnv allow                  # nix dev shell (bun, node, postgres)
bun install
bun run test                  # includes generating and building sample repos
bunx turbo run lint:check '//#lint:check:root'
```

Add a changeset (`bun run changeset`) to a pull request that changes a package.
The [wiki](wiki/index.md) covers how the repo is laid out, released and hosted.
