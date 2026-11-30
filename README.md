# shoemaker

[![npm](https://img.shields.io/npm/v/shoemaker)](https://www.npmjs.com/package/shoemaker)

Scaffold a Bun + Effect monorepo with strict tooling already wired up, then keep
it current as that tooling evolves.

```sh
bunx shoemaker init my-app
```

A short wizard asks what you're building. Everything else is decided for you,
configured, and passing on the first commit. The defaults are opinionated:
they're the setup I use for my own repos.

## What you get

- **Apps**: TanStack Start, Foldkit, Expo, Effect API and Effect CLI, plus
  library packages. The Effect API's contract is its own package, so any app
  can call it. A TanStack Start app can serve the API at `/api` and deploy it.
- **Foldkit rendering**: a Foldkit app server-renders by default. `vite build`
  prerenders the paths `src/entry.server.ts` lists, and the deployed host
  renders every other request with the same entry. `rendering: 'spa'` makes
  it a client-only app with an `index.html` instead. `domain: 'example.com'`
  sets the origin pages prerender on and, on Cloudflare, binds the custom
  domain.
- **API runtime**: an Effect API runs as a Bun server and, when the repo
  deploys to Cloudflare, also as a Worker. `runtime: 'worker'` makes it a
  Worker only (no Bun entry, tsdown build or `PORT`). `runtime: 'bun'` makes
  it a Bun server only, which is also what a container runs.
- **Client data**: a site that serves the API gets `packages/frontend`, the
  API's endpoints as Effect atoms with no React or UI, so every frontend reads
  the same atoms. The site's route loaders start them with
  [raf-effect-atom](https://raf-effect-atom.katt.dev), and server-rendered
  results reach the browser without a second request. `--no-frontend` keeps
  the plain `callApi` client instead.
- **Styling**: Tailwind on the web, and [Uniwind](https://uniwind.dev) on Expo,
  so React Native components take the same `className`s. A repo with more
  than one UI app gets `packages/theme`: one `tokens.css` holding the light
  and dark colors under shadcn/ui's names. Every app imports it, so
  `bg-background` is the same color on the web and on the phone. A `light` or
  `dark` class picks the theme; without one, the system setting does. `doctor`
  checks that every theme sets the same colors and every app imports the
  tokens.
- **Tooling**: Effect 4, strict TypeScript, oxlint with every rule at error,
  oxfmt, knip and jscpd. Every TypeScript file is typechecked and linted
  wherever it sits: the root's tsconfig takes any folder outside `apps/` and
  `packages/` (`stacks/`, `scripts/`), and each package's takes its whole
  folder but its build output, so a new folder needs no config.
  `bun run ts-coverage:check` (`shoemaker check ts-coverage`) fails on any
  tracked `.ts`/`.tsx`/`.mts`/`.cts` file no tsconfig includes.
- **Task runner**: turbo or nx
- **Secrets**: varlock or secretspec. In `.env.schema`, the lines between
  shoemaker's header and the `# ---` divider belong to the repo: varlock
  plugins (`@plugin`, `@initInfisical`, ...) go there and `sync` leaves them
  alone.
- **Remote secrets only**: secret values come from a remote store, never from a
  local file, gitignored or not. Every repo, public or private, uses a
  self-hosted Infisical.
  `.env.schema` and `secretspec.toml` start with its setup, AGENTS.md tells
  coding agents the rule, and `doctor` (`secrets-backend`) fails on a manager
  with no remote backend, a local provider, or a secret left in
  `.env`, `.env.local` or a stage's dotenv file (`.env.production.local`; not
  `.env.test`).
  The credential that opens the store comes from the environment, never a
  file, even an encrypted one. Infisical's URL comes from `INFISICAL_DOMAIN`,
  set on every machine, so no repo contains it.
- **Infra**: alchemy, deploying to Cloudflare or AWS, plus GitHub for repos
  and Actions secrets. The app Stack is the root `alchemy.run.ts`.
  `infra:deploy`, `infra:plan` and `infra:destroy` target stage `prod`, and
  `infra:dev` targets `dev`, instead of alchemy's per-user `live_$USER` and
  `dev_$USER`. `infra:deploy` doesn't ask to confirm (you ran it, so you meant
  it); `infra:destroy` still does. Any other stage is
  `bun run alchemy deploy --stage <name>`. A Foldkit `domain` is bound as-is
  only on `prod`; every other stage gets `<stage>.<domain>`
  (`pr-42.example.com`), so a preview never takes production's hostname.
- **Deploys from GitHub Actions**: `infra.ci: { repository: 'owner/name' }`
  follows [alchemy's CI guide](https://alchemy.run/environments/ci/).
  - `stacks/github.ts` is the credentials stack. On Cloudflare it mints a
    scoped account API token and writes `CLOUDFLARE_API_TOKEN` and
    `CLOUDFLARE_ACCOUNT_ID` as Actions secrets. On AWS it creates GitHub's
    OIDC provider and a role only this repository can assume, and writes
    `AWS_ROLE_ARN` and `AWS_REGION` as Actions variables. It also copies
    `INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET` and `INFISICAL_DOMAIN`
    from your environment into Actions secrets, so CI can read the app's
    secrets.
  - Run it from your machine with `bun run infra:github`, once and again to
    change the credentials; CI never runs it. Its profile needs a Cloudflare
    API token with API Tokens Write, or the Global API Key: Cloudflare's OAuth
    login can't create tokens. Its GitHub access comes from
    `alchemy profile edit --add GitHub` and `gh auth login` with the `repo`
    scope (add `workflow` if GitHub refuses to write the secrets).
  - `.github/workflows/deploy.yml` deploys `prod` once CI passes on the
    default branch, without cancelling a deploy partway. With
    `previews` (on by default), a pull request from the same repository also
    deploys `pr-<number>`, keeps one comment on the pull request with its
    URLs, and is destroyed when the pull request closes. Forks never deploy.
- **Environment**: a Nix dev shell, GitHub Actions CI that runs in that same
  shell (its bun, `nixPackages` and shellHook), and an AGENTS.md for coding
  agents
- **MCP servers**: `.mcp.json` gives coding agents the project's MCP servers:
  Cloudflare's observability server (Workers logs and traces) when the Stack
  registers Cloudflare. Sync merges its servers in, so ones you add stay.
- **OpenSpec**: `openspec/` for specs and proposed changes, the pinned
  [OpenSpec](https://github.com/Fission-AI/OpenSpec) CLI, and its agent skills
  in `.agents/skills` and `.claude/skills`. Sync writes the skills itself, so
  nothing lands in the home directory, where agents in every other project
  would load it. Leave `openspec` out of `features` (or `--extras`) for a repo
  that doesn't use it.
- **Android**: with an Expo app, `nix develop .#android` adds the Android
  SDK, NDK and JDK that its Gradle builds need, from nix, on NixOS too.
- **Releases**: changesets. An Expo app with
  `androidRelease: { package: 'dev.example.app' }` ships each release as a
  GitHub Release with a signed APK, which
  [Obtainium](https://obtainium.imranr.dev) installs and keeps updated.
  `bun run apk:<app>` builds the same APK locally. The app's README covers
  creating the upload key.

## Stay up to date

Your choices live in `shoemaker.config.ts`. When shoemaker's defaults change,
bump it and sync:

```sh
bunx shoemaker sync --dry-run   # preview the diff
bunx shoemaker sync
```

Sync never clobbers your work. Files you edited by hand are reported as
conflicts (`--force <glob>` takes the generated version), and it refuses to run
on a dirty git tree, so git is always your undo. Dependency versions are a
floor: one you've raised past shoemaker's stays. So is each package's own
version, which changesets owns once it moves. In a repo being adopted, sync
never drops a list entry from a file it merges into (`package.json`): the file
is a conflict naming the entries until you remove them by hand, and `--force`
does not override that. Files shoemaker owns whole (`turbo.jsonc`, tsconfigs)
are still replaced by `--force`.

Delete a file shoemaker wrote and sync leaves it deleted. A starter file is
skipped from then on. A file shoemaker owns is a conflict until you either add
its path to `unmanaged` in `shoemaker.config.ts`, which keeps it yours, or
restore it with `--force`.

Sync moves only the dependency pins it manages. `bun run effect-versions:check`
catches the rest of their families in `bun.lock`: every `@effect/*` package on
the `effect` version, and every `@alchemy.run/*` and `@distilled.cloud/*`
package on the version `alchemy` pins it to. `shoemaker check effect-versions
--fix` moves the catalog pins that fell behind; run `bun install` after it.

## Commands

| Command | What it does |
|---|---|
| `init [dir]` | Scaffold a new repo. Every wizard question is also a flag; `--yes` takes the defaults. |
| `sync` | Re-render the repo from `shoemaker.config.ts`. |
| `add app expo mobile` | Add an app or package, then sync. |
| `adopt <dir>` | Bring an existing repo under shoemaker. |
| `doctor <dir>` | Audit any repo against the current defaults. |
| `check <name>` | Run a repo checker (`catalog`, `effect-versions`, ...). |

## Just the configs

Don't want the scaffold? The configs are published on their own:

| Package | Usage |
|---|---|
| `shoemaker-oxlint-config` | `oxlint.config.ts`: `export default defineShoemakerConfig({ scope, react })` |
| `shoemaker-oxfmt-config` | `oxfmt.config.ts`: `export default defineShoemakerFormat()` |
| `shoemaker-typescript-config` | `"extends": "shoemaker-typescript-config/tsconfig.base.json"` |
| `shoemaker-knip-config` | `knip.ts`: `export default defineKnipConfig({ ... })` |

## Products

Libraries a project calls, versioned together and apart from the CLI. Nothing
generates their wiring yet.

| Package | What it is |
|---|---|
| [`shoemaker-admin`](packages/admin/README.md) | The core of an admin panel, without UI: access checks, the audit log, and what admins do to users, over Effect and Better Auth. |
| [`shoemaker-edgehog`](packages/edgehog/README.md) | Feature flags through OpenFeature, defined in the admin and evaluated in process. Error tracking is being built. |

## Contributing

```sh
direnv allow                  # nix dev shell (bun, node, postgres)
bun install
bun run test                  # includes generating and building sample repos
bunx turbo run lint:check '//#lint:check:root'
```

To release, add a changeset (`bun run changeset`) and merge the "version
packages" PR it opens.
