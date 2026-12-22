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

- **Apps**: TanStack Start, Effect UI (web and mobile), Expo, Effect API and
  Effect CLI, plus library packages. The Effect API's contract is its
  own package, so any app can call it. A TanStack Start app can serve the API
  at `/api` and deploy it.
- **Effect UI**: Effect UI (`effect/ui`) is the Effect team's frontend
  framework, shipped inside `effect` since 4.2.
  `@effect/ui-native` and `@effect/ui-devtools` release with `effect`, at
  its version. The repo's AGENTS.md sends coding agents to the guide that
  ships with the installed `effect` (`node_modules/effect/AGENTS.md` in each
  app, and the topic guides it links).
  - `effect-ui` (web) server-renders by default. With `rendering: 'ssr'`,
    `vite build` prerenders the paths `src/entry.server.ts` lists into
    `dist/client` and emits a web handler (`dist/server`, imported as
    `#server`) for every other path.
    `rendering: 'spa'` renders only in the browser. `domain: 'example.com'`
    is the origin pages prerender on and, on Cloudflare, the custom domain.
  - `effect-ui-native` (mobile) is an Expo project whose entry is Effect
    UI's (`@effect/ui-native`), so React Native renders with no React. It
    runs in an Expo development client (not Expo Go), opens deep links on its
    own scheme (`<name>://about`), and its Metro config pre-bundles release
    builds with Vite. It gets everything an Expo app gets: the Android dev
    shell, `ios`/`android` tasks and `androidRelease`. Its styles are plain
    objects, so it takes no part in the shared theme.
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
  `packages/` (`infra/`, `scripts/`), and each package's takes its whole
  folder but its build output, so a new folder needs no config.
  `bun run ts-coverage:check` (`shoemaker check ts-coverage`) fails on any
  tracked `.ts`/`.tsx`/`.mts`/`.cts` file no tsconfig includes. tsc doesn't
  read `.gitignore`, so reference clones go in `.external/`, a dot-folder
  the compiler and oxlint skip. A gitignored clone anywhere else is
  typechecked and linted on your machine only, where CI never sees it, and
  `shoemaker doctor` (and `adopt`) names the folder to move.
  Effect is imported from its barrels under its own names, as Effect's docs
  do: `import { Array, Effect } from 'effect'`, never `effect/Effect` or
  `Array as Arr`. `effecttsgo/prefer-barrel-import` and
  `effect-imports/no-renamed-effect-import` enforce it. Where a file needs
  the native global, it writes `globalThis.String`. A package can choose
  Alchemy's one-module-at-a-time style instead with `namespaceImportPackages`
  in its tsconfig, as `shoemaker-alchemy` does: there each module loads on
  its own and the barrel's ~45 ms start-up cost is skipped. `doctor` checks
  that a tsconfig setting its own `plugins` keeps one of the two.
  `ignore: ['docs/**']` keeps paths of the repo's own out of oxlint, oxfmt,
  knip and jscpd at once. `bun run nix:fmt:check` formats every tracked
  `.nix` file with the flake's formatter, not only `flake.nix`.
- **Checks of your own**: `checks` lists root scripts the repo writes itself
  (`{ check: 'nix:deadnix:check', fix: 'nix:deadnix:fix', inputs: ['**/*.nix'] }`),
  and sync runs them in `lint:check` and `lint` beside its own. `fix`
  replaces `check` in `lint`; `inputs` key the cache, and a check without
  them is never cached. The scripts stay yours: `doctor` fails on a check
  whose script the root `package.json` lacks, which turbo would otherwise
  skip without a word.
- **Tests**: vitest with `@effect/vitest`. A repo whose packages are all
  libraries can set `testRunner: 'bun'` instead: `bun test` in each package
  (passing with no tests), `bun:test` starter tests, and no vitest at all.
  AGENTS.md and `doctor`'s `no-bun-test` follow the choice.
- **Task runner**: turbo or nx
- **Secrets**: `secrets: 'infisical' | 'none'`. With `infisical` (which
  requires `infra.kind: 'alchemy'`), the Alchemy stack's `secrets` list
  (`infra/infisical.ts`) is the only source of values for deploys, local app
  processes and one-off commands. Each secret is defined once, in TypeScript,
  and `bun run secrets:check` proves a stage has them all. Which state store
  that needs, and how to define, check and set values, is in
  [Secrets and state](#secrets-and-state).
- **Remote secrets only**: values live in the self-hosted Infisical (or as
  Effect `Config` defaults in code), never in a dotenv file, gitignored or not.
  AGENTS.md tells coding agents the rule, and `doctor` (`secrets-backend`)
  fails on any leftover retired secrets-manager config or packages (an
  `.envrc` or `flake.nix` that still runs varlock or secretspec included), the
  Infisical CLI's `.infisical.json`, any dotenv assignment (except
  `.env.example`), or a stack that lists `Secrets.DotEnv`. The credential that opens the store comes from the
  environment or alchemy's profile (`~/.alchemy`, mode 0600, outside every
  repo). Infisical's URL comes from `INFISICAL_DOMAIN`, set on every machine,
  so no repo contains it.
- **Alchemy manages secrets end to end**: `infra.infisicalProject` (the
  project's slug, the repo's name unless you answer otherwise; the wizard asks)
  names the project, and the stacks load it through `@alchemy.run/infisical`
  (`infra/infisical.ts`, which sync rewrites). Stage `prod` reads Infisical's
  `prod` environment, every other stage `dev`. Who writes a value and who
  reads it decides how it is named, and the `secrets` skill gives agents the
  rules:
  a value only a person holds is defined once with `Secret` beside the code
  that reads it, and set with `bun run secrets:set` or the Infisical UI; a value a stack creates for a Worker
  it deploys is bound through the Worker's `env`, never published; one it
  creates for the repo's own code elsewhere is written with
  `Infisical.Secret`, under a name the reading module exports and the stack
  imports (its definition says `filledBy: 'stack'`, so infra imports down,
  never the reverse); one for someone else's
  code keeps the name that reader expects. The `infra:*` scripts call alchemy directly, and local
  processes (`dev` for Bun `effect-api` and non-Cloudflare `tanstack-start`,
  `apk:<app>` at stage `prod`, and one-off commands like
  `bun run shell --stage prod -- sh -c 'psql "$DATABASE_URL"'`) run through
  `alchemy-shell` from [`shoemaker-alchemy`](packages/alchemy/README.md),
  which loads the same stack `secrets` list and masks loaded values in piped
  output. On your machine alchemy logs in through your alchemy profile, set up
  once with a machine identity, whose login renews itself:

  ```sh
  alchemy profile edit --add Infisical --method universal-auth \
    --set clientId=env:INFISICAL_CLIENT_ID \
    --set clientSecret=env:INFISICAL_CLIENT_SECRET \
    --set apiBaseUrl=env:INFISICAL_DOMAIN
  ```

  Or use your own account, with the token of your Infisical CLI login:

  ```sh
  infisical login --domain "$INFISICAL_DOMAIN"
  infisical user get token --plain --silent |
    alchemy profile edit --add Infisical --method access-token \
      --set token=- --set apiBaseUrl=env:INFISICAL_DOMAIN
  ```

  The profile keeps a copy of that token, which expires with the CLI's login,
  after about 10 days. Run both commands again then, with `--reconfigure` in
  place of `--add`, and always log in first: with an expired login, `user get
  token` can hang. Your account must be a member of the project. Alchemy can't
  ask the CLI for a token itself; if repeating this becomes annoying, we may
  vendor its Infisical login into `shoemaker-alchemy` and add that.

  Before any login, every stack checks (`infra/infisical-guard.ts`) that it
  goes to `INFISICAL_DOMAIN`: a profile left without the API URL would send the
  credential to Infisical's cloud. Values exported in your shell win over
  Infisical's, and `--log-level debug` lists the keys each source loaded.
  `doctor` (`alchemy-secrets`) fails while `infra.infisicalProject` is unset,
  or on a Stack or credentials stack from an older shoemaker.
- **The Infisical project is created by the credentials stack**: with a CI
  deploy, `infra/github.run.ts` (`bun run infra:github`, run before the first
  `infra:deploy`) creates the project at its slug with `Infisical.Project`
  from [`shoemaker-alchemy`](packages/alchemy/README.md), with delete
  protection on, and the CI identity in it. Your profile's Infisical
  identity needs permission to create projects, and becomes the project's
  admin. A project you made by hand stays yours: set `infra.infisicalProject`
  to its UUID and the stack uses it as is. Without a CI deploy there is no
  credentials stack, so create the project by hand.
- **Infra**: alchemy, deploying to Cloudflare or AWS, plus GitHub for repos
  and Actions secrets. A file named `*.run.ts` is a stack, deployed by path:
  the root `alchemy.run.ts` for the app, and any other in `infra/`
  (`infra/github.run.ts`). The rest of `infra/` is code the stacks share, so
  nothing in there imports a `.run.ts` file, and knip reports a shared file
  nobody uses. `doctor` fails on a stack in `infra/` with another name, and
  while a `stacks/` folder remains. State lives in `.alchemy/` (`local`), Cloudflare, AWS, or a
  Postgres database the repo runs (`postgres`, Alchemy's own store, its URL
  read as `STATE_DATABASE_URL` from the stack's secrets; `infra.ci` with it
  needs `secrets: 'infisical'`). Remote state holds the values stacks write
  with `Infisical.Secret` unencrypted unless the stack adds Alchemy's state
  encryption.
  `infra:deploy`, `infra:plan` and `infra:destroy` target stage `prod`, and
  `infra:dev` targets `dev`, instead of alchemy's per-user `live_$USER` and
  `dev_$USER`. `infra:deploy` doesn't ask to confirm (you ran it, so you meant
  it); `infra:destroy` still does. Any other stage is
  `bun run alchemy deploy --stage <name>`. A repo whose stages are its own
  (one per host, say) sets `infra.scripts: false`, and sync writes no
  `infra:*` scripts. AGENTS.md tells agents to ask before running Alchemy at
  all; `infra.agentsMayRun: true` lets them run its dev, plan and deploy when
  a task needs them, though never a destroy. An Effect UI `domain` is bound
  as-is only on `prod`; every other stage gets `<stage>.<domain>`
  (`pr-42.example.com`), so a preview never takes production's hostname.
- **Alchemy profile.** `infra.profile` names the alchemy profile the repo
  deploys with, so a side project never lands on a work account; `init` asks
  for it (`--alchemy-profile`, default `personal`). The `infra:*` scripts and
  `shell` pass it to `--profile`, and the managed region of `.envrc` exports
  it as `ALCHEMY_PROFILE`, so a bare `bunx alchemy` or `alchemy profile edit`
  in the dev shell uses it too (a `.env` file can't: alchemy reads
  `ALCHEMY_PROFILE` only from the shell). Every stack runs
  `refuseOtherProfiles` from `infra/profile.ts` (owned) at import, with
  `Effect.runSync`, before
  alchemy opens the state store or logs in to Infisical: under any other
  profile, from `--profile`, `ALCHEMY_PROFILE` or alchemy's `default`, they
  throw. CI is exempt, since alchemy reads no profile there. `doctor` fails
  while `infra.profile` is unset or a stack doesn't run the guard. The guard
  checks the profile's name, not the account behind it, and credentials
  exported in the shell (`CLOUDFLARE_API_TOKEN`, AWS keys) still override
  any profile.
  An Effect UI web app deploys as a static site that runs its own
  `bun run build`. On Cloudflare, files in the build are served as they are,
  and every other request goes to a Worker (`src/worker.ts`) over the build's
  web handler, so unlisted pages still render; a SPA's misses get its app
  shell. On AWS it is static only: on-demand rendering isn't wired there, so
  an `ssr` app's unlisted paths are 404s.
- **Deploys from GitHub Actions**: `infra.ci: { repository: 'owner/name' }`
  follows [alchemy's CI guide](https://alchemy.run/environments/ci/). A repo
  with its own CI (`ci: 'none'`) gets the credentials stack and deploys from
  its own workflow; the deploy workflow comes only with `ci: 'github'`. For a
  repo on Gitea, set `forge: 'gitea'` too: sync then writes none of the GitHub
  files below (see [CI outside GitHub](#ci-outside-github)). `init` asks, or
  takes `--ci-deploy owner/name --ci-forge gitea`.
  - `infra/github.run.ts` is the credentials stack. On Cloudflare it mints a
    scoped account API token. A comment marks which permission groups every
    deploy needs (Workers Scripts, Account Settings, Secrets Store, Workers
    Tail) and which only hand-added KV, R2, D1, Queues or Pages resources
    need. When an app has a `domain`, the token also gets Zone Read, Workers
    Routes Write and DNS Write on the account's zones, so CI can attach the
    custom domain. With a secrets manager it writes the token and
    the account ID into Infisical (`prod`, folder `/ci`, which the stack
    creates with `Infisical.Folder`), and only deploys in GitHub Actions read
    that folder; without one,
    it writes them as the Actions secrets `CLOUDFLARE_API_TOKEN` and
    `CLOUDFLARE_ACCOUNT_ID`. On AWS it creates GitHub's OIDC provider and a
    role only this repository can assume, and writes `AWS_ROLE_ARN` and
    `AWS_REGION` as Actions variables. With a secrets manager it also creates
    the Infisical machine identity CI logs in as, with GitHub's OIDC token and
    only the `viewer` role. It trusts any token whose `repository` claim is
    this repository, which holds in either subject format GitHub issues.
    The stack writes the identity's ID (`INFISICAL_IDENTITY_ID`) and
    your `INFISICAL_DOMAIN` (as `INFISICAL_API_URL`) as Actions secrets. No
    Infisical credential is stored in GitHub. Your own Infisical identity
    needs rights in the project to manage machine identities and write
    secrets.
  - Run it from your machine with `bun run infra:github`, once and again to
    change the credentials; CI never runs it. Its profile's Cloudflare login
    must be able to create tokens: OAuth with the "Account API Token
    Provisioning" scope (All Scopes, or Custom Scopes with it ticked; Basic
    Scopes leave it out), or an API token with API Tokens Write. If minting
    the token fails with "Unauthorized to access requested resource",
    re-authorize with `bunx alchemy profile edit --reconfigure Cloudflare`.
    Its GitHub access comes from
    `alchemy profile edit --add GitHub` and `gh auth login` with the `repo`
    scope (add `workflow` if GitHub refuses to write the secrets).
  - With `ci: 'github'`, `.github/workflows/deploy.yml` deploys `prod` once CI passes on the
    default branch, without cancelling a deploy partway. With
    `previews` (on by default), a pull request from the same repository also
    deploys `pr-<number>`, keeps one comment on the pull request with its
    URLs, and is destroyed when the pull request closes. Forks never deploy.
- **Environment**: a Nix dev shell, GitHub Actions CI that runs in that same
  shell (its bun, `nixPackages` and shellHook), and an AGENTS.md for coding
  agents. Sync owns only the `use flake` region of `.envrc`; lines below it
  are yours. With `secrets: 'infisical'` the generated README shows an
  optional line that loads a few named values into the shell through
  `alchemy-shell --only ... --timeout 5s -- direnv dump`, and what that
  exposes (unmasked values, readable by agents, overriding the stack's
  providers in that shell).
- **MCP servers and skills**: Claude Code, Antigravity CLI and Codex share
  one set of project MCP servers and skills. You edit them in `.rulesync/`
  (`mcp.jsonc`, and `skills/<name>/` with each skill's files), and
  `bun run agents:sync` uses the pinned
  [Rulesync](https://github.com/dyoshikawa/rulesync) to write each harness's
  own files: `.mcp.json`, `.agents/mcp_config.json`, `.codex/config.toml`
  (its MCP table only), `.claude/skills/` and `.agents/skills/`. Commit both,
  so a fresh checkout needs no install step. `--dry-run` previews a sync.
  The root lint check (locally and in CI) runs `bun run agents:check`, which
  fails when the harness files are stale or one harness declares a server ID
  the source lacks (or lacks one it has). Each harness's fields may differ,
  through Rulesync's per-harness blocks, but never its server IDs. Removing
  a server from the source removes it from every harness. Removing a skill
  leaves its copies, which you delete by hand. Cloudflare's observability
  server (Workers logs and traces) sits in a shoemaker region of
  `mcp.jsonc` when the Stack registers Cloudflare. A server or skill added
  through a harness is imported first: see
  [Importing a server or skill](#importing-a-server-or-skill). New repos with `agents` get this
  (`features.agentToolingSync`). A config without the option keeps the older
  `.mcp.json`, which sync merges the Cloudflare server into; the CHANGELOG
  entry that added the option lists the steps to adopt it. To stop, set it
  to `false` and sync: the check goes and every file stays.
- **OpenSpec**: `openspec/` for specs and proposed changes, the pinned
  [OpenSpec](https://github.com/Fission-AI/OpenSpec) CLI, and its agent skills
  in `.agents/skills` and `.claude/skills`. Sync writes the skills itself, so
  nothing lands in the home directory, where agents in every other project
  would load it. Leave `openspec` out of `features` (or `--extras`) for a repo
  that doesn't use it.
- **Wiki**: `wiki` (or `--wiki`) gives the repo a project wiki from
  [`shoemaker-wiki`](packages/wiki/README.md): Markdown pages in `wiki/` that
  hold what stays true for months (what the project is, where it stands, its
  map, plans and lessons). Sync seeds `index.md`, `status.md`, `map.md`,
  `lessons.md` and the `llms.txt` catalog once, adds `wiki:dev`,
  `wiki:build`, `wiki:check` and `wiki:catalog`, runs `wiki:check` in
  `lint:check` and `wiki:catalog` in `lint`, writes the `wiki` agent skill,
  and gives AGENTS.md a wiki region. `hosting: 'local'` stops there: the site
  runs under `wiki:dev` and builds with `wiki:build`, and costs nothing.
  `hosting: 'cloudflare'` (which needs `infra.deploy: 'cloudflare'`) also
  declares `Wiki` in the seed `alchemy.run.ts`, deployed with the stack:

  ```ts
  // in shoemaker.config.ts
  wiki: { hosting: 'cloudflare', visibility: 'private', domain: 'wiki.example.com' },
  ```

  `visibility` is `private` unless set to `public`: the site sits behind
  Cloudflare Access, open only to the emails in the `WIKI_ALLOWED_EMAILS`
  secret, which the stack's `Secret.all` lists. In a public repo `wiki/` is
  public on GitHub whatever `visibility` says. `domain` is prod's host; other
  stages get `<stage>.<domain>`. A repo that already depends on
  `shoemaker-board` when the stack is seeded gets the board beside the wiki,
  whose thread references then open the board's app.
- **Agent skills**: with `agents`, sync writes
  [Kit Langton's skills](https://skills.kitlangton.com) (`effect`,
  `decisions`, `catch-up`, `pr-brief`, `simplify`) into `.agents/skills` and
  `.claude/skills`, board's and wiki's skills in a repo that depends on
  `shoemaker-board` or `shoemaker-wiki`, and a `secrets` skill with
  `secrets: 'infisical'`. His `api-design` and `first-principles` are general
  advice, so they are written only when `skills` turns them on. `simplify` goes only to
  `.agents/skills`, so Claude Code keeps its own `/simplify`. AGENTS.md gets a
  region saying where the repo differs from the `effect` skill (error tags,
  services, dotenv, lint). `skills: { 'catch-up': false, 'api-design': true }` in
  `shoemaker.config.ts` turns one off or on. Sync deletes a skill file it
  stops writing unless someone edited it, and `doctor` reports an edited
  copy: put the repo's own rules in AGENTS.md instead.
- **Android**: with an Expo or Effect UI native app, `nix develop .#android`
  adds the Android SDK, NDK and JDK that its Gradle builds need, from nix, on
  NixOS too.
- **Releases**: changesets. An Expo or Effect UI native app with
  `androidRelease: { package: 'dev.example.app' }` ships each release as a
  GitHub Release with a signed APK, which
  [Obtainium](https://obtainium.imranr.dev) installs and keeps updated.
  `bun run apk:<app>` builds the same APK locally. The app's README covers
  creating the upload key.

## Importing a server or skill

With `features.agentToolingSync`, a server or skill added through a harness
(`claude mcp add`, `codex mcp add`, Antigravity's MCP settings) is overwritten
by the next `bun run agents:sync`. Import it into `.rulesync/` first, one
harness at a time:

1. Import into a scratch folder, naming the harness (`claudecode`,
   `antigravity-cli` or `codexcli`; skills from `.agents/skills/` come in
   through `codexcli`):

   ```sh
   repo=$PWD scratch=$(mktemp -d)
   (cd "$scratch" && "$repo/node_modules/.bin/rulesync" import \
     --targets codexcli --features mcp,skills --output-root "$repo")
   diff -ru .rulesync "$scratch/.rulesync"
   ```

2. Review the diff: keep what is new, and compare a server or skill whose name
   both sides define differently. Skills `shoemaker sync` writes come along
   too: never move those into `.rulesync/`.
3. Copy what you keep into `.rulesync/` (a harness-only difference into that
   harness's block), then run `bun run agents:sync --dry-run`,
   `bun run agents:sync` and `bun run agents:check`.

## Secrets and state

This section is for a repo that adopts shoemaker for its secrets, with or
without deploying anything.

### What to choose

| Kind of repo | Config |
| --- | --- |
| Deploys from CI | remote `infra.state` (`cloudflare`, `aws` or `postgres`) and `infra.ci` (with `forge: 'gitea'` on Gitea) |
| Deploys from workstations only | remote `infra.state` |
| Only uses secrets (a game client, a scripts repo, a desktop app) | `deploy: 'none'`, `state: 'local'` |
| Manages its own Infisical project or identities | remote `infra.state` |

Loading secrets never reads or writes Alchemy state: the stack's `secrets`
list logs in to Infisical and reads the stage's environment. So a repo whose
stack makes no resources can keep the local state (`.alchemy/`, gitignored),
and every machine loads the same values without sharing it. `secrets:
'infisical'` with local state is allowed only with `deploy: 'none'` and no
`infra.ci`, and the generated `alchemy.run.ts` says so beside the store.

### Local state across machines

Local state is fine while it stays empty. Once a stack makes a resource, it
lives in one machine's `.alchemy/`, and another machine running the same stack:

- fails on a resource with a fixed name until it deploys with `--adopt`;
- creates a second copy of a resource with a generated name;
- leaves a resource orphaned when it is removed from code, since only the
  first machine's state knew it existed;
- takes no lock, so two machines deploying at once race.

Committing `.alchemy/` trades those for outputs in plaintext in git and merge
conflicts in state files. Move to a remote store (set `infra.state` and sync)
before adding the first resource instead.

### Sharing one remote store between repos

Alchemy keeps state per stack name and stage in every store (Postgres state's
tables and locks too), so two repos can share one Cloudflare, AWS or Postgres
store as long as their stack names (the first argument of `Alchemy.Stack`,
the repo's name by default) differ. Both repos must run the same Alchemy
release, which shoemaker pins: keep them on the same shoemaker version.

### Defining, checking and setting secrets

Each value a person holds is defined once with `Secret` from
[`shoemaker-alchemy/secrets`](packages/alchemy/README.md#defining-secrets),
beside the code that reads it. A value only scripts, builds, tools and CI read
goes in root `secrets.ts`:

```ts
import { Secret } from 'shoemaker-alchemy/secrets';

export const SentryToken = Secret.redacted('SENTRY_AUTH_TOKEN', {
  description: 'Sentry symbol upload',
});
export const MacSigningP12 = Secret.redacted('MAC_SIGNING_P12_BASE64', {
  description: 'Developer ID certificate, base64 .p12',
  stages: ['prod'],
});
```

A definition is an Effect `Config`: Effect code reads it with
`yield* SentryToken`. `secretDefinitions` in `alchemy.run.ts` collects
`secrets.ts` and shoemaker's own definitions (`STATE_DATABASE_URL` under
Postgres state); add the module of each package that defines one.

```sh
bun run secrets:check --stage prod                 # every definition prod needs, with its status
bun run secrets:set MAC_SIGNING_P12_BASE64 --stage prod < cert.b64
bun run secrets:set SENTRY_AUTH_TOKEN               # prompts without echoing
```

`secrets:check` reports each value as present, unset (optional), missing,
empty or invalid, without printing any, and exits 1 on a failure: run it in
CI before deploys and releases. `bun run shell -- <command>` runs the same
check first. `secrets:set` writes to the project and environment the stage
reads, refusing a value its definition rejects, and replaces an existing one
only with `--replace`. Never `echo` a value into it: pipe a file. A value a
stack writes with `Infisical.Secret` is defined with `filledBy: 'stack'` in
the package that reads it; `check` covers it and `set` refuses it.

### Reading secrets: Effect code and everything else

Each stage has one set of values, built from the stack's `secrets` list as a
deploy of that stage builds it. Effect code reads it in its own process; every
other command gets it as env vars from `alchemy-shell`:

- **An Effect script** provides
  [`StackSecrets.layer`](packages/alchemy/README.md#reading-a-stage-in-effect-code)
  from `shoemaker-alchemy/stack-secrets` and runs directly with `bun`. It names
  its stage, lists the definitions it needs so a missing value fails before any
  work, and never reads the shell, so a dev value exported there can't stand in
  for prod's. A script that reads two stages (copying prod's database to
  staging) uses `StackSecrets.loader()` and `StackSecrets.at(stage)`.

  ```ts
  release.pipe(
    Effect.provide(
      StackSecrets.layer({ stage: 'prod', require: [MacSigningP12] }),
    ),
  );
  ```

- **Anything else** (shell scripts, Vite, game-engine builds, MCP servers) runs
  under `bun run shell --stage <stage> -- <command>`, which flattens the same
  values into the command's environment and masks them in piped output.

A script run directly logs in with `infra.profile`, which `alchemy.run.ts`
re-exports as `alchemyProfile` from `infra/profile.ts`, as the package scripts
pass it to `--profile`. Importing `alchemy.run.ts` runs its profile guard, so
run such a script in the dev shell, which exports the profile. In CI it logs in
from the same variables Alchemy uses.

### CI outside GitHub

Credentials in the environment always win, in CI or not: `INFISICAL_TOKEN`,
or `INFISICAL_IDENTITY_ID` with the platform's OIDC token, which Alchemy finds
on GitHub Actions, GitLab CI, Vercel and GCP (elsewhere, put the token in
`INFISICAL_OIDC_TOKEN`). With `CI=true` and neither, the login fails, because
profiles are skipped in CI; without `CI`, the runner account's alchemy profile
is used. A runner without OIDC therefore either mints `INFISICAL_TOKEN` with a
universal-auth login before the job, or runs with the repo's profile
(`infra.profile`) under the runner's account and `CI` unset. Either way `INFISICAL_API_URL` must name the
self-hosted instance, or the guard refuses the login.

On Gitea, a stack can set the repository's Actions secrets and variables with
[`shoemaker-alchemy/gitea`](packages/alchemy/README.md#gitea). With
`infra.ci: { forge: 'gitea', repository: 'owner/name' }`, that stack
(`infra/gitea.run.ts`) and the deploy workflow are yours to write: sync
generates them only for GitHub.

### An existing Infisical project

To read a project made in the Infisical UI, set `infra.infisicalProject` to its
slug or UUID and sync: nothing is created, and local state is enough. To have
Alchemy manage it (its environments, identities and delete protection),
declare it with `Infisical.Project` from
[`shoemaker-alchemy/infisical`](packages/alchemy/README.md) with
`deleteProtection: true`, in a stack with remote state, and deploy that stack
once with `--adopt` so it takes over the project instead of creating another.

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

A file shoemaker owned whole and now manages only regions of (`.envrc`)
becomes the managed file if you never edited it; an edited one is a conflict
that `--force` replaces, after which you add your lines back outside the
regions.

Delete a file shoemaker wrote and sync leaves it deleted. A starter file is
skipped from then on. A file shoemaker owns is a conflict until you either add
its path to `unmanaged` in `shoemaker.config.ts`, which keeps it yours, or
restore it with `--force`.

Change an app's `kind` (Expo to Effect UI native, say) and sync swaps its
starter files for the new kind's. The lock records each app's kind. Starter files
nobody edited are replaced, deleted ones are written again, and the old
kind's untouched files the new kind doesn't have are removed. Edited ones
are conflicts that `--force` replaces. Until the conflicts are resolved,
the lock keeps the old kind, so every sync reports them again. `shoemaker doctor`
flags a kind change that hasn't been synced yet.

Sync moves only the dependency pins it manages. `bun run effect-versions:check`
catches the rest of their families in `bun.lock`: every `@effect/*` package on
the `effect` version (but tsgo and the language service, which release on
their own), and every `@alchemy.run/*` and `@distilled.cloud/*`
package on the version `alchemy` pins it to. `shoemaker check effect-versions
--fix` moves the catalog pins that fell behind; run `bun install` after it.

Alchemy releases every package at one version, and pins the
`@distilled.cloud` SDKs it uses at one version of theirs. The root catalog
and `overrides` hold every Alchemy package the repo installs to those
versions, including ones you add yourself (`@alchemy.run/sql`, a
`@distilled.cloud` SDK), so bun never installs two copies of one. Alchemy
is in beta and each release peers on one `effect` minor, so shoemaker moves
the two together.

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

Libraries a project calls. `shoemaker-wiki` releases with the CLI, because
sync installs and wires it (`wiki` above). The others are versioned together,
apart from the CLI, and wired by hand.

| Package | What it is |
|---|---|
| [`shoemaker-admin`](packages/admin/README.md) | The core of an admin panel, without UI: access checks, the audit log, and what admins do to users, over Effect and Better Auth. |
| [`shoemaker-edgehog`](packages/edgehog/README.md) | Feature flags through OpenFeature, defined in the admin and evaluated in process. Error tracking is being built. |
| [`shoemaker-board`](packages/board/README.md) | A board in a Cloudflare project where people and agents claim and hand on work, over a web app, MCP and a CLI. Alchemy's board example, held to this repo's rules. |
| [`shoemaker-wiki`](packages/wiki/README.md) | A project wiki of Markdown pages in `wiki/`, checked by `wiki check` (links, vocabulary, pages whose sources changed) and rendered as an Effect UI site, local or on Cloudflare. |

## Alchemy resources

[`shoemaker-alchemy`](packages/alchemy/README.md) holds Alchemy resources and
utilities upstream doesn't ship yet, each written as upstream would, to be
deleted once upstream ships it. Today: `Infisical.Project`, `Infisical.Folder`,
`Gitea.Secret` and `Gitea.Variable`, Grafana folders, dashboards, alerting and
data sources (with the Grafana SDK they call), and `alchemy-shell`.

## Preview builds

Every push to `main` and every pull request publishes installable builds of
every package to `https://shoemaker-pkg.ethanshoe.dev`, without an npm
release. `https://shoemaker-pkg.ethanshoe.dev/<package>/<tag>` redirects to a
build, where `<tag>` is a commit SHA, a short SHA, `branch:main`, `pr:<number>`
or `pr:<number>:<short-sha>`. A pull request lists its links in a comment.

The redirect's target, `/<package>/-/<sha256>.tgz`, is the build's content
address: it never points at other bytes, so pin that, not the tag. Resolve it
for each `shoemaker-*` package your repo installs, from the same tag:

```sh
curl -sI https://shoemaker-pkg.ethanshoe.dev/shoemaker-admin/pr:42 | grep -i '^location'
# location: /shoemaker-admin/-/<sha256>.tgz
```

Then pin them all in the root `package.json`'s `overrides`, and `bun install`:

```jsonc
"overrides": {
  "shoemaker-admin": "https://shoemaker-pkg.ethanshoe.dev/shoemaker-admin/-/<sha256>.tgz",
  "shoemaker-edgehog": "https://shoemaker-pkg.ethanshoe.dev/shoemaker-edgehog/-/<sha256>.tgz"
}
```

- **Pin every `shoemaker-*` package from one tag.** Packages of one
  publication depend on each other's builds (`shoemaker-edgehog`'s peer on
  `shoemaker-admin`, the CLI on `shoemaker-oxfmt-config`), so mixing commits
  installs two copies.
- **Use `versions` or `overrides`, not the catalog by hand.** `sync` owns
  the catalog's `shoemaker-*` ranges, so a preview URL written there is drift
  that `sync --check` reports. `versions` in `shoemaker.config.ts`
  (`{ 'shoemaker-alchemy': '<url>' }`) makes sync write it into the catalog
  itself; `sync` leaves root `overrides` alone. Delete either to go back to
  npm. `versions` takes any package shoemaker pins, so it also holds a
  dependency back or ahead of shoemaker's version.
- **Builds expire.** A pull request's builds last while it is open and a week
  after it closes. A build of `main` lasts a week after a newer push, and the
  newest build of `main` never expires. A fork's pull request gets only
  `pr:<number>:<short-sha>`. A tarball over 10 MB is refused.

## Contributing

```sh
direnv allow                  # nix dev shell (bun, node, postgres)
bun install
bun run test                  # includes generating and building sample repos
bunx turbo run lint:check '//#lint:check:root'
```

To release, add a changeset (`bun run changeset`) and merge the "version
packages" PR it opens.

`bun run pack:preview` builds and packs what the preview workflow publishes
into `.pkg/`, to inspect it locally.

`bun run update:agent-skills` vendors the agent skills sync writes: Kit's
from his site, each file checked against the SHA-256 its index lists, and
board's from `packages/board/skills`. Run it after editing board's skill.
`bun run update:generated-versions` runs it too.

### This repo's infrastructure

Three Alchemy stacks, deployed by hand at stage `prod` and never from CI:

- `infra/infisical-project.run.ts`, the `shoemaker` Infisical project the other
  two read their secrets from, with delete protection on.
- `alchemy.run.ts`, the preview registry: a Worker, an R2 bucket, a D1
  database and a KV namespace on the personal Cloudflare account, all within
  the Workers plan's included amounts at this repo's size.
- `infra/github.run.ts`, this repository's Actions secrets (`RELEASE_TOKEN`) and
  the `PKG_REGISTRY_READY` variable that turns the preview workflow on.

The last two read `GH_APP_ID`, `GH_APP_PRIVATE_KEY` and `RELEASE_TOKEN` from
the `shoemaker` project in Infisical, environment `prod`, by its slug. All
three refuse any alchemy profile but `personal`. Every secret a workflow reads is
listed in `infra/actions-secrets.ts`; `bun run actions-secrets:check`, part of
the root checks, fails on one that isn't.

Once:

1. Create a GitHub App with Checks and Pull requests write and Actions read,
   and install it on this repository.
2. With `INFISICAL_DOMAIN` set in the shell, add the logins to the `personal`
   profile: Cloudflare (personal account), GitHub
   (`alchemy profile edit --profile personal --add GitHub --config infra/github.run.ts`),
   and Infisical (the command in `infra/infisical.ts`). The Infisical
   identity needs permission to create projects in its organization.
3. `bun run infra:infisical` creates the project. The profile's identity
   becomes the project's admin. Add the three secrets to its `prod` environment.
4. In the repository's Actions settings, require approval for workflow runs
   from all outside collaborators.

Then deploy the registry before the secrets, since the variable turns the
workflow on:

```sh
bun run infra:plan     # what the registry deploy would change
bun run infra:deploy
bun run infra:github   # again whenever a value changes in Infisical
```

`bun run infra:destroy` removes the registry; repos pinned to its builds fail
to install until they go back to npm versions.
