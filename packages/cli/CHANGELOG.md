# shoemaker

## 0.2.21

### Patch Changes

- [`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `shoemaker doctor` reads the source files git would commit. It used to skip
  every folder with the same name as an ignored one: `/tmp` in `.gitignore` also
  hid `src/tmp`.

- [`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `doctor` reports a secret in an MCP config that git tracks, even when
  `.gitignore` names the file. An untracked, ignored file still passes.
  
  JSONC files are now read as JSONC: comments and trailing commas are fine, but
  JSON5 syntax such as single quotes or unquoted keys is an error.
  
  Existing repos: if `doctor` now names a config, move the token out of it,
  replace the token, and run `git rm --cached` on the file if it should stay
  local.

- [`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The changesets config and the Android release README name the repository in
  `infra.ci.repository` when it is on GitHub. They always named
  `EthanShoeDev/<name>`.
  
  Existing repos: sync does not rewrite either file. If your repository is
  elsewhere:
  
  1. Set `repo` under `changelog` in `.changeset/config.json` to it.
  2. Correct the Obtainium link in the app's `README.md`.

- [`00c9390`](https://github.com/EthanShoeDev/shoemaker/commit/00c93906a411654b2d617837a3ccb25f782e4e4e) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Log in to Infisical in the browser. `bun run secrets:login`
  (`alchemy-shell login`) opens the self-hosted instance's login page and stores
  your account's token in the repo's alchemy profile, replacing the
  `infisical user get token | alchemy profile edit` pipe.
  `alchemy profile edit` offers the same **Browser login** for Infisical.
  
  - The login lasts about 10 days. Once it expires, every stack names the command
    that logs in again.
  - A profile with a machine identity's login keeps it unless `--replace` is
    passed.
  - `alchemy-shell login` was a way to run a program named `login`; that is now
    `alchemy-shell -- login`.
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A repo whose
  `infra/infisical.ts` or `infra/infisical-guard.ts` is `unmanaged` gets the
  script but not the expiry message.

- [`e1495f2`](https://github.com/EthanShoeDev/shoemaker/commit/e1495f2d4f50b1b3719f8919f4a5f504be6994db) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.2.1 → 4.2.2
  - `oxlint`: 1.98.0 → 1.99.0
  - `tanstackRouter`: ^1.171.0 → ^1.172.1
  - `expoSdk`: ~58.1.4 → ~58.1.5
  - `@effect/tsgo`: 0.79.0 → 0.80.0
  - `oxfmt`: 0.83.0 → 0.85.0
  - `knip`: ^6.57.0 → ^6.59.0
  - `jscpd`: ^5.4.4 → ^5.5.0
  - `@tanstack/eslint-plugin-query`: ^5.108.9 → ^5.109.0
  - `nx`: ^24.1.1 → ^24.2.1
  - `tsdown`: ^0.23.11 → ^0.23.13
  - `@fission-ai/openspec`: 2.4.1 → 2.4.2
  - `rulesync`: 52.0.0 → 57.0.0
  - `vite`: ^8.4.4 → ^8.4.6
  - `@vitejs/plugin-react`: ^6.3.1 → ^6.4.0
  - `@tanstack/react-start`: ^1.170.1 → ^1.170.3
  - `@tanstack/router-plugin`: ^1.170.1 → ^1.170.3
  - `@tanstack/react-query`: ^5.108.9 → ^5.109.0
  - `@tanstack/react-router-ssr-query`: ^1.167.3 → ^1.167.4
  - `flow-remove-types`: ^2.349.0 → ^2.353.0
  - `shiki`: ^4.7.0 → ^4.8.2
  - `expo-router`: ~58.1.1 → ~58.1.2
  - `expo-linking`: ~58.0.17 → ~58.0.18
  - `nixpkgs` in a new repo's `flake.lock`: 1e69be9 → dc6ea02
  - `android-nixpkgs` in a new Expo repo's `flake.lock`: 37100df → 13e31de
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.21

## 0.2.20

### Patch Changes

- [`05d7e2a`](https://github.com/EthanShoeDev/shoemaker/commit/05d7e2ae2875191e69c19eb84c70d64341398651) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A project wiki. `shoemaker-wiki` keeps Markdown pages in `wiki/`, checked by
  `wiki check` (frontmatter, directives, links to pages, headings and repo
  files, status markers, board thread ids, prose about how a page was written,
  pages whose `sources` changed since their `verified` commit, code fence
  options, diagrams, file trees and the `wiki/llms.txt` catalog), and renders
  them as a prerendered Effect UI site, served by `wiki dev` and built by
  `wiki build`. The site is styled with Tailwind CSS in light and dark, with
  a Ctrl+K search dialog, collapsible sidebar groups, contents that follow the
  reader, previous and next, each page's last commit date and a menu on a
  phone; `theme: { accent }` in `wiki/wiki.config.ts` sets its color. Pages
  get Starlight's components as directives (`Aside`, `Steps`, synced `Tabs`,
  `Details`, `Cards`, `LinkCard`, `FileTree`, `Badge`, `Icon`,
  `LinkButton`), framed code blocks with titles, line and text marks, diffs
  and a copy button, and Mermaid diagrams drawn at build time; `/wiki/guide/`
  shows each one. `Wiki` in
  `shoemaker-wiki/alchemy` deploys the site to Cloudflare from the stack,
  private behind Cloudflare Access unless `visibility: 'public'`.
  
  `wiki: { hosting: 'local' | 'cloudflare', visibility?, domain? }` in
  `shoemaker.config.ts` (or `init --wiki`) makes sync seed `wiki/index.md`,
  `status.md`, `map.md`, `lessons.md` and `llms.txt`, add `shoemaker-wiki` and
  the `wiki:dev`, `wiki:build`, `wiki:check` and `wiki:catalog` scripts, run
  `wiki:check` in `lint:check` and `wiki:catalog` in `lint`, write the `wiki`
  skill and give AGENTS.md a wiki region. A new repo with `hosting:
  'cloudflare'` gets `Wiki` in its seed `alchemy.run.ts`, its allow list in
  `Secret.all` when private, and the board beside it when the repo already
  depends on `shoemaker-board`.
  
  The board's web app opens a thread at `?thread=<id>`, on whatever channel
  holds it, after sign-in; each thread has a Link to its address.
  
  Existing repos: add the `wiki` key and run `bun run shoemaker:sync` and
  `bun install`. Sync never rewrites `alchemy.run.ts`, so a hosted wiki and a
  hand-built docs site need these steps:
  
  1. For `hosting: 'cloudflare'`, edit `alchemy.run.ts`: import
     `{ Wiki, WikiAllowedEmails }` from `shoemaker-wiki/alchemy`, add
     `const wiki = yield* Wiki({ root: import.meta.dirname })` to the stack's
     program (with `visibility: 'public'` or `domain: '<host>'` if the config
     sets them, and `boardAppUrl: board.appUrl` if the stack declares the
     board), return `wiki: wiki.url`, and, for a private wiki in a repo with
     `secrets: 'infisical'`, add `{ WikiAllowedEmails }` to the
     `Secret.all([...])` list. Then set the allow list for each stage, as
     comma-separated emails on standard input
     (`printf 'a@example.com,b@example.com' | bun run secrets:set WIKI_ALLOWED_EMAILS --stage prod`),
     and do the one-time Zero Trust setup in `shoemaker-wiki`'s README.
  2. If the repo has a docs site of its own, move each page into `wiki/` at the
     same path under the docs root (`docs/guide/setup.md` becomes
     `wiki/guide/setup.md`, a folder's landing page becomes its `index.md`).
     Give each page `title` and `description` frontmatter; replace sidebar
     settings with `order` and `label`, and drop every other field.
  3. Rewrite links: a link to another page becomes its relative file
     (`./setup.md#install`) or its address with a trailing slash
     (`/guide/setup/`), and a link into the code becomes a relative path to
     the file (`../../src/cache.ts`). `bun run wiki:check` lists every link
     that still points nowhere.
  4. Replace status badges (emoji or styled spans) with status markers:
     `:Status[done]{date="2026-12-21"}`, using `done`, `building`, `blocked`,
     `dropped`, `idea`, `proposed`, `approved` or `partial`, dated when the
     state last changed (`git log -- <file>` shows when).
  5. Replace the site's components with directives: `Aside`, `Steps`, `Tabs`,
     `Details`, `Cards`, `LinkCard`, `FileTree`, `Badge`, `Icon` and
     `LinkButton` cover the usual ones, and code fences take `title`, line
     marks and `diff` with `lang` (the site's `/wiki/guide/` page shows each).
     A `mermaid` fence becomes a diagram; `bun run wiki:check` names any it
     can't draw. For anything else, define a
     directive in `wiki/wiki.config.ts` with `defineWiki` and `directive`, as
     `shoemaker-wiki`'s README shows.
  6. Run `bun run wiki:catalog`, then `bun run wiki:check` until it passes, and
     compare the pages in `bun run wiki:dev` with the old site.
  7. Delete the old site: its folder, its scripts and dependencies, and its
     resource in `alchemy.run.ts`. Removing the resource destroys the deployed
     site on the next deploy, so do it in the same change that deploys the
     wiki. Run `bun run shoemaker:sync` and `bunx shoemaker doctor`.

- [`46c646b`](https://github.com/EthanShoeDev/shoemaker/commit/46c646bd6b5264815a562ee26b4b915851581d15) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Shorter agent instructions. The generated `AGENTS.md` drops general advice, the
  `git stash` ban and repeated rules, and `sync` rewrites its regions. What only
  some tasks need moved out of it: defining and publishing secrets to a new
  `secrets` skill (written with `secrets: 'infisical'`), and importing an MCP
  server or skill to shoemaker's README. The `wiki` skill no longer asks for an
  `AGENTS.md` line per lesson.
  
  `api-design` and `first-principles` are no longer written by default. `sync`
  deletes the copies it wrote unless they were edited. To keep them, set
  `skills: { 'api-design': true, 'first-principles': true }` in
  `shoemaker.config.ts` before syncing.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.20

## 0.2.19

### Patch Changes

- [`5f3d035`](https://github.com/EthanShoeDev/shoemaker/commit/5f3d03596f9e07db11a2ceafda4c9ed802e5e02f) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Options for a repo with tooling of its own, so an adopted repo takes sync's
  output as it is instead of patching shoemaker:
  
  - `testRunner: 'bun'`: a repo of library packages tests on Bun's runner
    (`bun test --pass-with-no-tests` per package, `bun test packages` at the
    root), with no vitest, a `bun:test` starter test, and AGENTS.md and
    `doctor`'s `no-bun-test` to match. A config with an app is rejected.
  - `checks`: root scripts the repo writes itself, run by `lint:check` (and
    their `fix` by `lint`), cached by their `inputs` or never cached without
    them. `doctor` fails on a check whose script the root `package.json` lacks.
  - `ignore`: globs oxlint, oxfmt, knip and jscpd all skip.
  - `versions`: a version in place of shoemaker's, by package name (a preview
    build's URL until its release). `SHOEMAKER_VERSION_OVERRIDES` still wins;
    an unknown package or `latest` is rejected.
  - `infra.scripts: false`: no `infra:*` scripts, for a repo whose stages are
    its own; AGENTS.md names Alchemy itself instead.
  - `infra.agentsMayRun: true`: AGENTS.md lets agents run Alchemy's dev, plan
    and deploy without asking. A destroy still needs the user.
  
  And for every repo:
  
  - `nix:fmt:check` and `nix:fmt:fix` format every tracked `.nix` file, not
    only `flake.nix`, so a repo with Nix modules may now see unformatted files.
  - knip treats `scripts/**/*.ts` as entry points (files run by path).
  - A package whose sources are all ignored passes oxlint instead of failing on
    no files.
  
  To bring an existing repo along:
  
  1. **Update.** Bump the `shoemaker` packages, run `bunx shoemaker sync`, then
     `bun install`.
  2. **Nix formatting.** If the repo has `.nix` files besides `flake.nix`, run
     `bun run nix:fmt:fix` and commit what it changes.
  3. **Drop a local patch.** A repo that patched shoemaker for these options
     (a `patches/shoemaker@*.patch` listed in `patchedDependencies`) deletes
     the patch file and its `patchedDependencies` entry, keeps its
     `shoemaker.config.ts` as it is (the option names are the same), and runs
     `bun install` and `bunx shoemaker sync --check`, which must report no
     drift.
  4. **Check.** Run `bunx turbo run lint:check`, `bun run test` and
     `bunx shoemaker doctor` until all pass. A failure on `own-checks` names a
     `checks` entry with no root script: add the script or drop the entry.

- [`9158987`](https://github.com/EthanShoeDev/shoemaker/commit/91589876e7015ee3b63004521658d142d2e53c45) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Sync writes agent skills into the repo. With `features.agents`, Kit Langton's
  skills (`effect`, `api-design`, `first-principles`, `decisions`, `catch-up`,
  `pr-brief`, and `simplify`, which goes only to `.agents/skills` so Claude Code
  keeps its own `/simplify`) land in `.agents/skills` and `.claude/skills`, and
  board's skill does too in a repo that depends on `shoemaker-board`. AGENTS.md
  gains an `effect-skill` region saying where the repo differs from the
  `effect` skill. `skills: { <name>: false }` in `shoemaker.config.ts` turns one
  off; `true` turns one on.
  
  Sync now deletes a file in a skill folder that it wrote and no longer writes,
  if nobody edited it. `doctor` reports an edited copy of a skill sync writes.
  
  Existing repos: `bun run shoemaker:sync` adds the skills and the region. Then:
  
  1. If sync reports a skill file as untracked or a conflict, the repo already
     holds its own copy (board's README used to say to copy it in). Compare the
     two. Move anything the repo added into AGENTS.md's Project notes, then run
     `bun run shoemaker:sync --force '.claude/skills/<name>/**' --force '.agents/skills/<name>/**'`.
  2. If the repo has `.claude/skills/simplify/` from an earlier copy of Kit's
     skills, delete it, so Claude Code's built-in `/simplify` comes back.
  3. If the repo keeps Kit's skills in `.rulesync/skills/`, delete them there and
     run `bun run agents:sync`: sync owns them now.
  4. Run `bunx shoemaker doctor` and fix any agent-skills finding.

- [`a962450`](https://github.com/EthanShoeDev/shoemaker/commit/a9624502bef4e5ffa9644e4af09dd140d88d0389) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Turn on the anti-slop rules the shared config had off, as anti-slop, Maple
  and Kit Langton's Effect lint pack all do:
  `require-readable-spacing`, `require-safety-comment-for-type-assertion`,
  `no-unknown-parameters`, `no-unknown-returns`, `no-unsafe-dictionary-type`,
  `no-shape-in-symbol-names`, `no-known-value-widening` and
  `no-array-filter-map`, and `no-conditional-empty-object-spread` (see the
  Effect rules changeset). `anti-slop-effect/no-service-constructor-imports`
  stays off: `make*` is an ordinary factory prefix.
  
  - `require-readable-spacing` was off as "owned by oxfmt", but oxfmt only keeps
    blank lines; it never adds them. The rule adds them, and its autofix does
    all the work. It stays off for `**/vendor/**`, which keeps upstream's form.
  - `shoemaker-oxlint-plugins` refreshes the vendored anti-slop to upstream
    `63dbb09` (2026-11-20). Its spacing rule keeps consecutive single-line
    bindings together and no longer crashes on a `declare module` block.
  - Generated code has the blank lines the spacing rule asks for. A new repo's
    seeded API test names its suite after the app (`'api'`, not `'Api'`), so a
    repo with two Effect APIs gets no jscpd clone from them.
  - `shoemaker-alchemy/ssh` renames two exported types: `ClientShape` is now
    `Session` and `RunContextShape` is now `RecipeRun`.
  
  To bring an existing repo along:
  
  1. **Update.** Run `bunx shoemaker sync`, then `bun install`, so the repo has
     this version of the shoemaker packages.
  2. **Spacing.** Run `bunx turbo run oxlint:fix`, then `bun run oxfmt:fix`.
     The autofix only inserts blank lines; the formatter keeps them.
  3. **List the rest.** Run `bunx turbo run lint:check --continue`. Every
     remaining `anti-slop(...)` report is a line to change by hand.
  4. **Type assertions** (`require-safety-comment-for-type-assertion`). Remove
     the assertion where a narrowing, a Schema decode or a better type does the
     job. Otherwise write `// SAFETY: <the invariant that makes it hold>` on the
     line above the assertion or its statement. State the real reason; an
     existing comment that already explains the cast can start with `SAFETY:`.
  5. **`unknown` and loose records** (`no-unknown-parameters`,
     `no-unknown-returns`, `no-unsafe-dictionary-type`,
     `no-known-value-widening`). Give the value its real type first:
     `Schema.Json` for JSON, the caller's type, a generic, or `satisfies` for a
     table whose keys are known. Where the value really is unchecked input (a
     parsed config file, a dynamic import, a document of any shape), decode it
     with a Schema at the boundary (`Schema.Json` for any JSON) and pass the
     decoded type on; a catch-all takes a generic, and a third-party callback
     the library's own exported type. Write no disable comments.
  6. **Names with "shape"** (`no-shape-in-symbol-names`). Rename for the
     domain role, as the repo's service interfaces already are
     (`Context.Service<AccessRules, Access>`), and update every use.
  7. **Alchemy SSH types.** Replace `ClientShape` with `Session` and
     `RunContextShape` with `RecipeRun` wherever the repo imports them from
     `shoemaker-alchemy/ssh`.
  8. **Check.** Run `bunx turbo run lint:check` and `bunx turbo run test`.

- [`9a26a7e`](https://github.com/EthanShoeDev/shoemaker/commit/9a26a7e93272ccccf7ed1daef0f28a8771e7867a) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Import Effect from its barrels under its own names, as Effect's docs do:
  `import { Array, Effect } from 'effect'` and `import { HttpClient } from 'effect/http'`,
  never `effect/Effect` or `Array as Arr`.
  
  - `shoemaker-typescript-config` sets `barrelImportPackages: ["effect"]` on the
    language service plugin, which turns on `effecttsgo/prefer-barrel-import`
    (already at `error`) and makes auto-import write the barrel form.
  - `shoemaker-oxlint-plugins` adds `effect-imports/no-renamed-effect-import`,
    on at `error` in `shoemaker-oxlint-config`. It reports a renamed named
    import from `effect` or `effect/*`. Namespace imports are not checked.
  - `shoemaker doctor` gains `effect-import-style`: a tsconfig that sets its own
    `plugins` replaces the shared entry whole, so it must keep the language
    service with `barrelImportPackages` or `namespaceImportPackages` for
    `effect`.
  - Generated code imports from the barrels without aliases.
  - `shoemaker-alchemy` keeps Alchemy's one-module-at-a-time style
    (`namespaceImportPackages`), so its modules load without the barrel during
    Alchemy runs.
  
  To bring an existing repo along:
  
  1. **Update.** Run `bunx shoemaker sync`, then `bun install`, so the repo has
     this version of the shoemaker packages.
  2. **List the work.** Run `bunx turbo run lint:check --continue`. Every
     `effecttsgo(prefer-barrel-import)` and
     `effect-imports(no-renamed-effect-import)` report is a line to change.
  3. **Deep imports.** Rewrite `import * as X from 'effect/X'` as
     `import { X } from 'effect'`, and `import * as X from 'effect/http/X'` as
     `import { X } from 'effect/http'` (the same for every subpath), merged into
     the file's existing import from that barrel. A named import from a module
     (`import type { PlatformError } from 'effect/PlatformError'`) becomes an
     import of the module from the barrel, and its uses are qualified
     (`PlatformError.PlatformError`).
  4. **Aliases.** Import each export under its own name (`Array as Arr` becomes
     `Array`) and rename its uses in the file, spreads included
     (`Arr.map` and `...Arr.map` become `Array.map`). Do the same in template
     strings that emit code, such as generators.
  5. **Native globals.** In a file that now imports Effect's `Array`, `String`,
     `Number`, `Boolean` or `Record`, the bare name is Effect's module. Run
     `bunx turbo run typecheck`: an error that the module has no call signature
     (`String(n)`) or no such member (`Array.from`) marks a native use. Write
     `globalThis.String(n)` or `globalThis.Array.from(...)` there.
  6. **Packages that keep the deep style.** For a package written in Alchemy's
     style, set in its tsconfig
     `"compilerOptions": { "plugins": [{ "name": "@effect/language-service", "diagnostics": false, "namespaceImportPackages": ["effect"] }] }`,
     and list `@effect/language-service` (`catalog:`) in its devDependencies.
  7. **Check.** Run `bunx turbo run lint:check`, `bun run test` and
     `bunx shoemaker doctor` until all pass.

- [`a962450`](https://github.com/EthanShoeDev/shoemaker/commit/a9624502bef4e5ffa9644e4af09dd140d88d0389) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New Effect rules in `shoemaker-oxlint-plugins`, on at `error` in the shared
  config:
  
  - `effect-edges/effect-run-at-edges`: `Effect.run*`, a runtime's run methods
    and `runMain` only in an entry point. The idea and name come from the
    unpublished `kit-effect` plugin in Kit Langton's Effect skill. Entry points
    are named, not listed: the new `entryFiles` (`bin.ts`, `src/main.{ts,tsx}`,
    `src/worker.ts`, `entry.ts`, `entry.*.ts`, `*.runtime.ts`, `*.run.ts`,
    `scripts/**`, `bench/**`) and the `shoemaker/entry-points` block turn the
    rule off there.
  - `effect-failures/no-effect-die`, `no-effect-or-die`, `no-throw-in-effect`,
    `no-try-catch` and `effect-loops/no-yield-in-loop`, after Maple's rules of
    the same names (written from their descriptions).
  - `error-tags/deterministic-error-tag`: a `Schema.TaggedError`'s tag is its
    deterministic key, `<package>/<path>/<Name>`, as tsgo already requires of
    services. Two packages' `Unauthorized` no longer share a `_tag`. It fixes
    the tag itself.
  - `anti-slop/no-conditional-empty-object-spread` is on.
  
  Tests are exempt from all but the tag rule. Vendored code is exempt from all.
  
  The packages now follow them, with no disable comments except five places
  where Alchemy's types take only an Effect that cannot fail:
  
  - Every `Schema.TaggedError` tag is renamed to its key, for example
    admin's `Forbidden` is `shoemaker-admin/core/errors/Forbidden`, board's
    `Unauthorized` is `shoemaker-board/domain/src/session.middleware/Unauthorized`,
    edgehog's flag errors are `shoemaker-edgehog/core/flag-errors/<Name>` and
    `Ssh.ConnectionLost` is `shoemaker-alchemy/ssh/src/errors/ConnectionLost`.
    Class names are unchanged. Admin's API, board's RPC and MCP, and edgehog's
    flag API send these tags to clients.
  - `shoemaker-admin`: failures that used to be defects are typed.
    `AdminSetupError` (now exported from `core/errors`), `MalformedRecord` and
    `AccountStoreFailed` join `UserDirectory`, `PasswordLinks`, `LinkSender` and
    `AdminSessions.find` (so `impersonatedBy`), and the users endpoints' and
    `AdminAuth` middleware's error schemas; `ActionUnaudited` and
    `AuditReadFailed` join `AuditLog.list` and `audit.list`. `adminApi`,
    `adminAccessLayer`, `runMigrations` and `promoteAdmins` fail with
    `AdminSetupError`/`MalformedRecord` where they died. A failed account update
    is `AccountStoreFailed`, and so is a rejected Better Auth call, which used to
    be a defect: `UserDirectory.list`/`get`, `Impersonation.undo` and
    `LinkSender.ready` gain it too. The users endpoints' read and write errors
    are one group, `AccountErrors`. All answer 500, with the cause logged only.
  - `shoemaker-edgehog`: `FlagStore`'s methods can fail with
    `FlagsUnavailable`, and every `FlagsApi` endpoint can answer 503
    `FlagStoreUnavailable`, with the cause logged only.
  - `shoemaker-board`: `ReadyTasks` declares `Domain.ConsistencyTimeout`.
  - `shoemaker-utils`: `browserBundle` fails with the new `BundleFailed`, and
    `postgresLayer` and `Postgres.database` with the new `PostgresFailed`.
  - Types that were `unknown` or loose records are real types, with no
    disable comments left for them. `shoemaker-admin`'s `AnyAuth` types the
    results and data it uses. `shoemaker-alchemy/ssh`: `Json` is
    `Readonly<Record<string, ReportValue>>` (new `ReportValue`), and
    `ProvisionProps.vars` takes `VarValue` (new `VarScalar`, `VarValue`,
    `VarList`, `VarRecord`): JSON's scalars and `Redacted`, in lists and
    records to any depth, where it took `unknown`. `RecipeLoader.import` returns `Promise<object>`,
    `Secret.all` takes `ReadonlyArray<object>`, a Grafana contact point's
    `settings` hold `Schema.Json`, and `SecretCheck.describeIssue` takes the
    message first.
  - `shoemaker-spanoptic`: `onExport` returns an `Effect<void>` the TUI runs,
    not a callback. The bin is `src/bin.ts`; `./cli` exports the `spanoptic`
    command without running it.
  
  To bring an existing repo along:
  
  1. **Update.** Run `bunx shoemaker sync`, then `bun install`. Follow the
     profile guard changeset's steps too.
  2. **Tags.** Run `bunx turbo run oxlint:fix` to rename every error tag, then
     change each `catchTag`, `catchTags` key, `Match.tag` and `_tag ===` that
     names an old tag, in the repo and in any client that reads its errors
     (typecheck finds the `catchTag`s). Do the same for the shoemaker packages'
     tags listed above that the repo catches.
  3. **Entry points.** Run `bunx turbo run lint:check --continue`. A file that
     runs an Effect and is a program's start but has another name moves to one
     of the `entryFiles` names (a bin to `src/bin.ts`, a script to `scripts/`).
     Anywhere else, return the Effect to the caller instead of running it.
  4. **TanStack Start runtime.** A TanStack Start app with
     `src/api-client.ts` (an API served with no frontend package) renames it to
     `src/api.runtime.ts`, and its test to `test/api.runtime.test.ts`, then
     updates the imports of `callApi`. The file runs the app's ManagedRuntime,
     which only an entry point may.
  5. **Defects.** Replace each `Effect.die`, `orDie` and `throw` in Effect code
     with a `Schema.TaggedError` the caller can handle, even for a state that
     should not happen, and let it flow through the signatures. `try`/`catch`
     becomes `Effect.try`, `Effect.tryPromise` or `Result.try`.
  6. **Loops.** A `yield*` in a loop becomes `Effect.forEach` (it runs one at a
     time unless given `concurrency`), `Effect.findFirst` or `Effect.whileLoop`
     for one that stops early, `Stream.paginate` for paging, `Effect.repeat` or
     `Effect.retry` for retries, or a recursive Effect.
  7. **Spreads.** `...(cond ? { a } : {})` becomes an object built step by step,
     or a choice between two whole objects; keep key order where it is
     serialized.
  8. **Upstream API changes.** Add the new admin, edgehog and utils errors to
     whatever handles those calls, and make an `onExport` passed to spanoptic
     return an Effect.
  9. **Check.** Run `bunx turbo run lint:check` and `bunx turbo run test`.

- [`64d28ce`](https://github.com/EthanShoeDev/shoemaker/commit/64d28cea2a3d0febe448018e6284c7738cd24091) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The setup comment in `infra/infisical.ts` also says how to log alchemy in to
  Infisical as yourself on a workstation, with the token of your `infisical
  login`. Machine identities and CI's OIDC login work as before, and a profile
  that has one needs no change.
  
  To use your own account in an existing repo, once per machine and alchemy
  profile:
  
  1. **Join the project.** In Infisical, add your account to the repo's project
     (`infra.infisicalProject`). A project a stack created has only the identity
     that created it as a member, and reading it as anyone else fails with a 403.
  2. **Log in.** With `INFISICAL_DOMAIN` set, the user runs
     `infisical login --domain "$INFISICAL_DOMAIN"`. Don't skip it: with an
     expired login, the next command can hang.
  3. **Store the token.** Add `--profile <name>` when the repo sets
     `infra.profile`, and use `--add` instead of `--reconfigure` if the profile
     has no Infisical login yet:
  
     ```sh
     infisical user get token --plain --silent |
       bunx alchemy profile edit --reconfigure Infisical --method access-token \
         --set token=- --set apiBaseUrl=env:INFISICAL_DOMAIN
     ```
  
  4. **Check.** `bun run secrets:check` must read every stage.
  
  The token expires with the CLI's login, after about 10 days; repeat steps 2 and
  3 then. If that becomes annoying, shoemaker may vendor Alchemy's Infisical login
  and have it ask the CLI for the token.

- [`a962450`](https://github.com/EthanShoeDev/shoemaker/commit/a9624502bef4e5ffa9644e4af09dd140d88d0389) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated code now passes the new Effect rules (runs only at entry points,
  typed failures, deterministic error tags) with no disable comments:
  
  - `infra/profile.ts`: `refuseOtherProfiles` is an Effect that fails with
    `ProfileRefused`. A stack runs it at import with
    `Effect.runSync(refuseOtherProfiles)`, which throws the same message as
    before. `doctor`'s `alchemy-profile` check looks for that call.
  - `infra/infisical.ts`: with CI, `infisicalProject` is a `Config` that fails
    with a `ConfigError` when `infra.infisicalProject` is unset, in place of a
    defect. `yield* infisicalProject` is unchanged.
  - The error tags in `infra/profile.ts`, `infra/infisical.ts` and
    `infra/infisical-guard.ts` are keyed by the repo's root package:
    `<root>/infra/infisical-guard/InfisicalHostMismatch`,
    `<root>/infra/infisical/MissingInfisicalProject`,
    `<root>/infra/profile/ProfileRefused`.
  - A shared frontend package's `src/api-client.ts`: before an app seeds its
    transport, a request fails with an `HttpClientError` (a `TransportError`
    with the same message) instead of dying.
  - A TanStack Start app's `src/api.server.ts` reads the page request's cookie
    with `Option.liftThrowable`, not `try`/`catch`.
  - `AGENTS.md` says which files may run an Effect and that failures stay typed.
  
  To bring an existing repo along (sync rewrites the `infra/` modules and
  `AGENTS.md`; the rest are seeds it never touches):
  
  1. **Update.** Run `bunx shoemaker sync`, then `bun install`.
  2. **Stacks.** In `alchemy.run.ts` and every `infra/**/*.run.ts`, replace
     `refuseOtherProfiles();` with `Effect.runSync(refuseOtherProfiles);`, and
     add `Effect` to the file's `import { … } from 'effect'` if it is missing.
     `bunx shoemaker doctor` reports any stack still calling the old form.
  3. **Frontend package.** If the repo has `packages/<frontend>/src/api-client.ts`,
     replace the `Effect.die(…)` default of `apiTransportAtom` with a client
     whose every request fails: define
     `const unseeded = HttpClient.make((request) => Effect.fail(new HttpClientError.HttpClientError({ reason: new HttpClientError.TransportError({ request, description: '<the old message>' }) })))`,
     make the atom `Atom.make(Layer.succeed(HttpClient.HttpClient, unseeded))`,
     and import `HttpClientError` from `effect/http`.
  4. **TanStack Start app.** If `apps/<app>/src/api.server.ts` has a
     `pageCookie` with `try`/`catch`, replace it with
     `const requestHeaders = Option.liftThrowable(getRequestHeaders);` and in
     `inProcessFetch` read
     `Option.flatMapNullishOr(requestHeaders(), (headers) => headers.get('cookie'))`,
     setting the header only when it is `Some`.
  5. **Root scripts.** A root `*.ts` that runs an Effect (`BunRuntime.runMain`,
     `Effect.runPromise`) moves under `scripts/`, where entry points live;
     fix its relative imports.
  6. **Tags.** Search for the old tags `'MissingInfisicalProject'` and
     `'InfisicalHostMismatch'` in `catchTag` or `_tag` checks and use the new
     keys.
  7. **Check.** Run `bunx turbo run lint:check typecheck --continue`.

- [`c265de8`](https://github.com/EthanShoeDev/shoemaker/commit/c265de84f72fd03c812a4a90d39ee3adeb18c398) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `expoSdk`: ~58.1.3 → ~58.1.4
  - `oxfmt`: 0.82.0 → 0.83.0
  - `knip`: ^6.56.0 → ^6.57.0
  - `jscpd`: ^5.4.3 → ^5.4.4
  - `@tanstack/eslint-plugin-query`: ^5.108.7 → ^5.108.9
  - `eslint-plugin-playwright`: ^2.12.2 → ^2.12.3
  - `turbo`: ^2.11.14 → ^2.11.17
  - `tsdown`: ^0.23.10 → ^0.23.11
  - `bun-types`: ^1.4.5 → ^1.5.0
  - `rulesync`: 47.0.0 → 52.0.0
  - `@types/react`: ^19.3.3 → ^19.3.4
  - `vite`: ^8.4.2 → ^8.4.4
  - `@tanstack/react-query`: ^5.108.7 → ^5.108.9
  - `flow-remove-types`: ^2.346.0 → ^2.349.0
  - `expo-router`: ~58.1.0 → ~58.1.1
  - `typescript`: ^7.0.2 → 7.1.2, exact
  - `@effect/tsgo`: 0.78.0 → 0.79.0
  - `oxlint` and `@oxlint/plugins`: 1.97.0 → 1.98.0
  - `oxlint-tsgolint`: 7.0.2009 → 7.1.2000
  - nixpkgs in a new repo's `flake.lock`: 5845f98 → 1e69be9
  
  Bun moves from 1.4.5 to 1.5.0: `packageManager`, `devEngines`, the flake's
  overlay (new archive hashes) and the CI setup action, and `doctor`'s
  `bun-version` check expects 1.5.0.
  
  TypeScript, oxlint, oxlint-tsgolint and `@effect/tsgo` move as one: the
  `prepare` script's `effect-tsgo patch` refuses a TypeScript, oxlint or tsgolint
  the installed `@effect/tsgo` doesn't list, and 0.79.0 lists only tsgolint
  7.1.2000. TypeScript is exact so a new repo can't resolve past what it lists.
  
  `shoemaker-spanoptic` moves to `@opentui/core` 0.9.19, and the config packages
  to the knip, oxfmt, oxlint, tsgolint, `@effect/tsgo` and lint plugin versions
  above.
  
  Existing repos, in order:
  
  1. If the root catalog has `typescript` above 7.1.2, set it to `7.1.2`: sync
     never lowers a version the repo raised itself.
  2. Run `bun run shoemaker:sync`.
  3. Re-enter the dev shell, so it has Bun 1.5.0, then run `bun install`.
  4. Move the tag by hand in a Dockerfile on `oven/bun:1.4.5`; `doctor` reports it.
- Updated dependencies [[`a962450`](https://github.com/EthanShoeDev/shoemaker/commit/a9624502bef4e5ffa9644e4af09dd140d88d0389), [`c265de8`](https://github.com/EthanShoeDev/shoemaker/commit/c265de84f72fd03c812a4a90d39ee3adeb18c398)]:
  - shoemaker-oxfmt-config@0.2.19

## 0.2.18

### Patch Changes

- [`8ddd4a8`](https://github.com/EthanShoeDev/shoemaker/commit/8ddd4a8f0e247f56b03092c586b6a44aa974c123) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `expoSdk`: ~58.1.2 → ~58.1.3
  - `@effect/tsgo`: 0.76.2 → 0.78.0
  - `knip`: ^6.55.0 → ^6.56.0
  - `tsdown`: ^0.23.9 → ^0.23.10
  - `@types/node`: ^26.6.11 → ^26.6.12
  - `@changesets/cli`: ^3.1.0 → ^3.2.0
  - `@fission-ai/openspec`: 2.3.0 → 2.4.1
  - `rulesync`: 45.0.0 → 47.0.0
  - `expo-router`: ~58.0.35 → ~58.1.0
  - `expo-dev-client`: ~58.0.22 → ~58.0.23
  - nixpkgs in a new repo's `flake.lock`: 58deea6 → 5845f98
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.18

## 0.2.17

### Patch Changes

- [`e8bc22a`](https://github.com/EthanShoeDev/shoemaker/commit/e8bc22af2ec85bde5d69864f2fd0d56ce18e21a4) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A repo on Gitea can say so, and gets no GitHub deploy files.
  
  - **`infra.ci.forge`** is `'github'` (the default, so existing configs don't change) or `'gitea'`. For Gitea, sync writes no `infra/github.run.ts`, `infra:github` script or deploy workflow. Shoemaker doesn't generate the Gitea versions: write `infra/gitea.run.ts` with `shoemaker-alchemy/gitea`, and your own deploy workflow.
  - **`init`** asks whether to deploy from GitHub Actions, Gitea Actions or neither, with the git remote's host first. It now asks with `--ci none` too. Without prompts, pass `--ci-deploy owner/name --ci-forge gitea`.
  - **`adopt`** reads the repository from `infra/gitea.run.ts`.

- [`2253710`](https://github.com/EthanShoeDev/shoemaker/commit/2253710e2dfa71c9525d19e93c15a677bdb74e6b) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A config with `kind: 'foldkit'` now fails like any other unknown app kind: `sync` and `doctor` stop with the config error that lists the kinds shoemaker generates, at `["apps"][<n>]["kind"]`, and write nothing. The dedicated `RetiredAppKind` error is gone, and `adopt` treats a Foldkit app as any framework it doesn't generate, leaving it out of the config it writes.
  
  A repo with a Foldkit app ports it by the numbered steps under [0.2.14 in the CLI's changelog](https://github.com/EthanShoeDev/shoemaker/blob/main/packages/cli/CHANGELOG.md#0214) ("Drop the `foldkit` app kind"), from whichever 0.2.x it is on. Their step 2 sets the app's kind to `'effect-ui'` before step 3 runs `bunx shoemaker@latest sync`, so they work with this release too.

- [`e8bc22a`](https://github.com/EthanShoeDev/shoemaker/commit/e8bc22af2ec85bde5d69864f2fd0d56ce18e21a4) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Stacks are named `*.run.ts`, so `infra/` shows which files deploy and which are code the stacks share.
  
  - **BREAKING: `infra/github.ts` is now `infra/github.run.ts`.** `alchemy.run.ts` stays at the root. Deployed resources are not affected: Alchemy keys state by stack name and stage, not by file.
  - **Sync never writes a second credentials stack.** While the old file exists, sync reports a conflict with the `git mv` to run, and `--force` doesn't override it. `infra:github` already points at the new path by then, so it fails instead of deploying a starter.
  - **knip** treats only `infra/**/*.run.ts` as entry points, so it now reports unused files and exports in the rest of `infra/`. Exports of the generated `infra/infisical.ts` are exempt.
  - **Doctor**: `infra-folder` fails on a stack in `infra/` not named `*.run.ts`, and `alchemy-profile` checks every stack for `refuseOtherProfiles()`, not only the generated two.
  - **AGENTS.md** states the rule.
  
  Existing repos with `infra.kind: 'alchemy'`, in order:
  
  1. Before syncing, rename each stack in `infra/`, which is any file there with `export default Alchemy.Stack(`: `git mv infra/github.ts infra/github.run.ts`. Leave shared code, and scripts run with `bun`, as they are. Commit the renames, since sync needs a clean tree.
  2. Bump `shoemaker` to this release, run `bun install`, then `bun run shoemaker:sync`. It updates the `infra:github` script and `knip.ts`.
  3. Update what sync doesn't own: package scripts and docs that name the old path, such as a hand-written `infra:github` with `--config infra/github.ts`, and `knip.ts` entries outside the managed region. An `ignoreIssues` entry for `infra/infisical.ts` exports is no longer needed.
  4. If a file in `infra/` imports a `.run.ts` file, move what it needs into a shared file.
  5. Run `bunx shoemaker doctor` and the root checks. Fix or delete what knip now reports in `infra/`. Prove the stacks with typecheck only: never run `infra:*` to test the rename.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.17

## 0.2.16

### Patch Changes

- [`5c29191`](https://github.com/EthanShoeDev/shoemaker/commit/5c29191e6c07fb28603e06edc321e475c8aa4b9b) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Each repo deploys with one alchemy profile, and its stacks refuse any other,
  so a side project never lands on a work account.
  
  - **`init` asks** which alchemy profile the repo deploys with
    (`--alchemy-profile`, default `personal`; blank leaves alchemy's
    `default`) and writes it to `infra.profile`.
  - **`infra/profile.ts`** (owned) exports `alchemyProfile` and
    `refuseOtherProfiles()`. New repos' `alchemy.run.ts` and `infra/github.ts`
    call the guard at import, before alchemy opens the state store or logs in
    to Infisical. It throws unless the profile alchemy would pick (`--profile`,
    else `ALCHEMY_PROFILE`, else `default`) is `infra.profile`, and passes in CI,
    where alchemy reads no profile. `alchemyProfile` moved here from
    `infra/infisical.ts`.
  - **`.envrc`** exports `ALCHEMY_PROFILE` in its managed region, so a bare
    `bunx alchemy`, `alchemy profile edit` or an Effect script in the dev shell
    uses the repo's profile too.
  - **AGENTS.md** tells agents to stop at a profile refusal and never pass
    another `--profile` or change `ALCHEMY_PROFILE` to get past it.
  - **Doctor** (`alchemy-profile`) fails while `infra.profile` is unset, or
    while `alchemy.run.ts` or `infra/github.ts` doesn't call
    `refuseOtherProfiles()`.
  
  The guard checks the profile's name, not the account behind it. Credentials
  exported in the shell (`CLOUDFLARE_API_TOKEN`, AWS keys) still override any
  profile.
  
  Existing repos with `infra.kind: 'alchemy'`, in order:
  
  1. In `shoemaker.config.ts`, set `infra.profile` to the alchemy profile the
     repo deploys with (`personal` for a side project). Ask the user if it
     isn't clear which one; `alchemy profile list` shows what this machine
     has.
  2. Bump `shoemaker` to this release, run `bun install`, then
     `bun run shoemaker:sync`. Sync writes `infra/profile.ts`, adds the export
     to `.envrc`, and passes `--profile` in the `infra:*` and `shell` scripts.
     Run `direnv allow` afterwards.
  3. `alchemy.run.ts` is a starter file sync never rewrites. At the top, after
     the imports, add:
  
     ```ts
     import { refuseOtherProfiles } from './infra/profile.ts';
  
     refuseOtherProfiles();
     ```
  
     If it re-exports `alchemyProfile` from `./infra/infisical.ts`, import it
     from `./infra/profile.ts` instead.
  4. Do the same in `infra/github.ts` if the repo has one, importing from
     `./profile.ts`.
  5. Delete any profile guard written by hand, now that the generated one runs:
     a module exporting something like `refuseOtherAccounts` (and its calls in
     every stack), an `ALCHEMY_PROFILE` export in `flake.nix`'s `shellHook`,
     an `ALCHEMY_PROFILE` line in `.env.local` or `.env.schema`, and a hard-coded
     `--profile` in package scripts that sync doesn't own. If such a guard also
     checked something the generated one doesn't (an account ID, the GitHub
     repository in CI), tell the user rather than dropping it silently.
  6. Run `bunx shoemaker doctor`; `alchemy-profile` should pass. Prove the
     stacks with typecheck only: never run `infra:*` to test the guard.

- [`647d455`](https://github.com/EthanShoeDev/shoemaker/commit/647d4550a3e8858c00089798191101e4e25e3514) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Fixes from moving repos to 0.2.15, Postgres state, a managed `.envrc`, clearer
  secrets rules, and stack files in `infra/`.
  
  - **Sync works mid-upgrade.** The published `shoemaker` bin bundles Effect. A
    repo's root `overrides` pin every Effect package to the repo's version, so
    the CLI used to run on the Effect the repo was leaving and
    `bun run shoemaker:sync` crashed (`PathFilter`) during the sync that moves
    it.
  - **Every Effect package moves together.** Sync holds an Effect package the
    repo added itself (`@effect/sql-d1`, `@effect/platform-browser`) at
    `effect`'s version in the root catalog, as it already did in `overrides`.
    Root catalog entries count even when no package uses them yet.
  - **Postgres state.** `infra.state: 'postgres'` keeps Alchemy state with
    Alchemy's own Postgres store (`@alchemy.run/sql`), its URL read as
    `STATE_DATABASE_URL` from the stack's secrets. It is a remote store, so
    `secrets: 'infisical'` accepts it; `infra.ci` with it needs
    `secrets: 'infisical'`. `bun run infra:github` reads the URL from your
    shell, since that stack may create the Infisical project. Remote state
    (Cloudflare, AWS or Postgres) holds the values stacks write with
    `Infisical.Secret` unencrypted unless the stack adds Alchemy's state
    encryption.
  - **`.envrc` is managed.** Sync owns only the `use flake` region; lines
    below it are yours. A `.envrc` you never edited upgrades by itself. The
    generated README shows an optional `alchemy-shell --only ... --timeout 5s
    -- direnv dump` line for loading a few values into the shell, and what that
    exposes.
  - **Secrets rules in AGENTS.md.** Who writes a value and who reads it decides
    how it is named: read a hand-entered value once where it is used; bind a
    value a stack makes for its own Worker through `env` instead of publishing
    it; for a published value, the reading module owns the name and the stack
    imports it (infra imports down, never the reverse); a value for someone
    else's code keeps that reader's name.
  - **Doctor.** `monorepo-layout` now says where cross-package tests go
    (a workspace package such as `packages/integration`). The secrets check
    also fails on an `.envrc` or `flake.nix` that still runs varlock or
    secretspec, and on the Infisical CLI's `.infisical.json`. A new
    `infra-folder` check fails while `stacks/` remains.
  - **BREAKING: stack files live in `infra/`.** `stacks/infisical.ts`,
    `stacks/infisical-guard.ts` and `stacks/github.ts` move to `infra/`.
  
  Existing repos, in order:
  
  1. Bump `shoemaker` (and `shoemaker-alchemy`) to this release and run
     `bun install`, then `bun run shoemaker:sync` and `bun install` again. The
     newly installed CLI is the bundled one, so this works even while the repo
     still pins the Effect it is leaving; no `bunx` is needed.
  2. If sync reports a conflict on `.envrc`, run
     `bun run shoemaker:sync --force .envrc`, then add your own lines back
     below the `shoemaker:end dev-shell` marker. Replace any `varlock` or
     `secretspec` line with the README's `alchemy-shell --only` line if the
     repo needs values in its shell, or drop it.
  3. Move the stack files sync can't move:
     1. `git mv stacks/github.ts infra/github.ts` (if it exists).
     2. In `alchemy.run.ts`, import `./infra/infisical.ts` instead of
        `./stacks/infisical.ts`.
     3. Move any other file in `stacks/` to `infra/` and fix its imports.
     4. Delete the old `stacks/infisical.ts` and `stacks/infisical-guard.ts`
        that sync reported as orphans, then the empty `stacks/` folder.
     5. Run `bun run shoemaker:sync`, then `bun run shoemaker:sync --check`.
  4. A repo that keeps Alchemy state in its own Postgres database:
     1. Set `infra.state: 'postgres'` and `secrets: 'infisical'`, and sync.
        `alchemy.run.ts` is a starter file sync never rewrites, so keep your
        own state setup there or switch it to the generated
        `postgresState({ url: Config.Redacted('STATE_DATABASE_URL') })`.
     2. Put `STATE_DATABASE_URL` in Infisical. Values an older tool kept in a
        subfolder move to the environment's root folder, which
        `infra/infisical.ts` reads.
     3. Delete `.infisical.json` and any Infisical address written in code;
        it comes from `INFISICAL_DOMAIN` and your alchemy profile.
     4. Set up the alchemy Infisical profile on each machine (README).
     5. Upgrade every machine and CI job to the same Alchemy release together:
        Postgres state's format follows Alchemy's.
  5. Confirm your login reaches Infisical without touching infrastructure:
     `bun run shell --stage prod -- true` logs `Loaded N values for stage prod`,
     with N above zero.
  6. Run `bunx shoemaker doctor`.

- [`b8aae2b`](https://github.com/EthanShoeDev/shoemaker/commit/b8aae2bc0de070261a591edc83ef9bec4d2cadc3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A new lint rule, `indirection/no-needless-indirection`, reports a name that
  only stands in for code used in one place. The reader has to jump to it, and
  Effect's own rules match whole expressions, so they go quiet behind it:
  `prefer-typed-schema-decoder`, `missed-pipeable-opportunity`,
  `catch-all-tag-dispatch-to-catch-tag` and others.
  
  It reports:
  
  - **Held codecs**: `const decodeUser = Schema.decodeUnknownEffect(User)`, even
    exported or used several times. One with options is reported only when it has
    a single use in its own file.
  - **Second names**: `const a = b`, `const orDie = Effect.orDie` and
    `const { orDie } = Effect`.
  - **Held operators**: `const toDie = Effect.catch(…)` or a `flow(…)` used once.
  - **One-use helpers**: a small function with a single use, with a higher size
    limit where it sits inside an Effect expression.
  
  It leaves alone what earns a name: exported, generic and recursive functions,
  type guards, hooks and React components, named `Effect.fn('…')` spans, regexes,
  bit arithmetic, and functions that would not fit at their call. It also says
  nothing where inlining might change what the code does: a parameter default or
  rest, a name that means another variable at the call, or an argument that would
  be read later, in another order or not at all. Vendored code is exempt. It has no
  options, and a comment does not exempt a helper. Where a name is worth keeping,
  disable the line with the reason:
  
  ```ts
  // oxlint-disable-next-line indirection/no-needless-indirection -- one of two parallel lists, kept side by side
  const rootChecks = …
  ```
  
  Generated code passes the rule.
  
  Existing repos, in order:
  
  1. Bump the shoemaker packages to this release, run `bun install`, then
     `bun run shoemaker:sync`. Sync rewrites `infra/profile.ts` and
     `infra/infisical.ts`, so don't edit those by hand.
  2. Sync never rewrites starter files. Fix these two if the repo has them:
     - An Effect UI app's `src/App.ts`: move the `AppRoute.match(…)` of
       `pageTitle` into `head`, as `const title = AppRoute.match(model.route, …)`,
       and use `title` in `Head.title`.
     - `alchemy.run.ts`, when a single app binds a domain: replace
       `domain: host('example.com')` with the expression `host` returns, the
       domain filled in, and delete `host`. With two or more domains it stays.
  3. Run `bun run lint:check` and fix the held codecs first. Apply each one where
     the value is, `Schema.decodeUnknownEffect(User)(value)`, and keep only the
     schema at module level: name an inline schema (`const Users =
     Schema.Array(User)`) instead of its decoder. For an exported codec, export
     the schema and update its importers. A codec that is part of a published
     package's API keeps its name, with a disable.
  4. Lint again before going on. Effect's rules can now see those calls and may
     report real problems, most often `decodeUnknown*` on a value that already
     has the schema's type: use `decodeEffect` or `decodeOption` there.
  5. Inline the one-use helpers, and move their comments with them. Where a
     helper fills a hole in a long template string, make it a local const above
     the template instead.
  6. Turn a named condition (`isBehind(a, b)`) into a local const of the same
     name right above the `if`, so the name stays. Keep the order of the checks
     when an earlier one guards a later one.
  7. Don't force an inline that reads worse, or that only typechecks with a cast.
     Give the value a typed local const, or keep the helper with a disable and
     its reason.
  8. Run oxfmt, typecheck and the tests. Never run `infra:*` to test the change
     to `alchemy.run.ts`; typecheck proves it.

- [`c159d9d`](https://github.com/EthanShoeDev/shoemaker/commit/c159d9ddac03a72e446a19294cec763c93003bf5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Secrets defined in TypeScript, proven and set from the repo, and local state
  for repos that only use secrets.
  
  - **Definitions.** With `secrets: 'infisical'`, sync creates a root
    `secrets.ts` starter file for values a person holds that scripts, builds,
    tools and CI read, and new repos' `alchemy.run.ts` exports
    `secretDefinitions`, collecting it and shoemaker's own definitions
    (`STATE_DATABASE_URL` under Postgres state, which the stack now reads
    through that definition).
  - **`secrets:check` and `secrets:set`.** Root scripts for
    `alchemy-shell check` and `alchemy-shell set` (with `--profile` when
    `infra.profile` is set). `bun run shell` checks a stage's definitions
    before starting a command.
  - **`infra/infisical.ts`** exports `infisicalTarget(stage)`, which
    `stageSecrets` reads from and the new `infisicalStore` writes to,
    `ownedSecrets`, and `StateDatabaseUrl` under Postgres state.
  - **Local state for repos that deploy nothing.** `secrets: 'infisical'` now
    accepts `state: 'local'` when `deploy` is `'none'` and `infra.ci` is
    unset: loading secrets never touches state. `init` asks about secrets for
    such a repo, and `adopt` infers it. The generated stack says beside its
    state store that local state holds nothing while the stack makes no
    resources.
  - **AGENTS.md** tells agents to define each secret once with `Secret` beside
    its reader (or in `secrets.ts`), to prove a stage with `secrets:check`, to
    set values by piping a file into `secrets:set` and never by `echo`, and to
    mark a value a stack writes `filledBy: 'stack'`.
  - **README.** A new "Secrets and state" section says which state store each
    kind of repo needs, what local state means across machines, how repos share
    one remote store, how to define, check and set secrets, how CI outside
    GitHub logs in, and how to use or adopt an existing Infisical project.
  
  Existing repos with `secrets: 'infisical'`, in order:
  
  1. Bump `shoemaker` and `shoemaker-alchemy` to this release, run
     `bun install`, `bun run shoemaker:sync` and `bun install` again. Sync
     rewrites `infra/infisical.ts`, creates `secrets.ts` if it is missing, and
     adds the `secrets:check` and `secrets:set` scripts.
  2. `alchemy.run.ts` is a starter file sync never rewrites. Add to it:
  
     ```ts
     import { Secret } from 'shoemaker-alchemy/secrets';
  
     import {
       infisicalStore,
       ownedSecrets,
       stageSecrets,
     } from './infra/infisical.ts';
     import * as RootSecrets from './secrets.ts';
  
     // after the default export:
     export const secretDefinitions = Secret.all([RootSecrets, ownedSecrets], {
       store: infisicalStore,
     });
     ```
  
     With Postgres state, also import `StateDatabaseUrl` there and pass it as
     the store's URL: `postgresState({ url: StateDatabaseUrl })`.
  3. For each value a person holds, define a `Secret` in the package that reads
     it (or in `secrets.ts` for scripts, builds and tools), with a description,
     and replace each inline `Config.Redacted('NAME')` or `Config.String('NAME')`
     read of it with the definition (`yield* Name`). Add each package module
     that defines one to the `Secret.all` list.
  4. For each value a stack writes with `Infisical.Secret` for the repo's own
     code, give the reader's definition `filledBy: 'stack'`, and in the stack
     write under `Secret.nameOf(TheDefinition)` instead of a repeated string.
  5. Run `bun run secrets:check --stage prod`, and once at a dev stage
     (`bun run secrets:check`). Fill what is missing with
     `bun run secrets:set NAME --stage <stage> < file`, never with `echo`.
  6. Add `bun run secrets:check --stage prod` to CI before deploys and releases.
  7. A repo whose stack makes no resources may set `infra.deploy: 'none'` and
     `infra.state: 'local'` (with no `infra.ci`), sync, and point
     `alchemy.run.ts` at `Alchemy.localState()`. Read the README's "Local state
     across machines" first.
  
  Removing the `secretDefinitions` export turns the check and `set` off again;
  the definitions keep reading as plain `Config`.

- [`e1aa229`](https://github.com/EthanShoeDev/shoemaker/commit/e1aa2297c3ebdedc20bd39b34c3d7bbc07c30b87) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Effect scripts read a stage's secrets in their own process with
  `StackSecrets.layer` from `shoemaker-alchemy/stack-secrets`, instead of
  running under `bun run shell`.
  
  - **`infra/profile.ts`** exports `alchemyProfile`, set from
    `infra.profile` (or `undefined`), and new repos' `alchemy.run.ts`
    re-exports it, so a script run directly logs in with the same profile the
    package scripts pass to `--profile`.
  - **AGENTS.md** tells agents that an Effect script provides
    `StackSecrets.layer({ stage, require })` listing the definitions it reads
    and runs directly with `bun`, that a script reading two stages uses
    `StackSecrets.loader()` and `StackSecrets.at(stage)`, and that
    `bun run shell` is for commands outside Effect.
  - **README** says which way each kind of command reads secrets.
  
  Existing repos with `secrets: 'infisical'`, in order:
  
  1. Bump `shoemaker` and `shoemaker-alchemy` to this release, run
     `bun install`, then `bun run shoemaker:sync`. Sync writes
     `infra/profile.ts`, which exports `alchemyProfile`.
  2. `alchemy.run.ts` is a starter file sync never rewrites. Add after
     `secretDefinitions`:
  
     ```ts
     // The profile shoemaker-alchemy/stack-secrets logs in with when a script
     // reads a stage itself.
     export { alchemyProfile } from './infra/profile.ts';
     ```
  
  3. For each Effect script a package script runs as
     `bun run shell --stage <stage> -- bun <script>`:
     1. Provide the stage at the script's entry, listing every `Secret` it
        reads:
  
        ```ts
        import { StackSecrets } from 'shoemaker-alchemy/stack-secrets';
  
        program.pipe(
          Effect.provide(
            StackSecrets.layer({ stage: 'prod', require: [MacSigningP12, PackageRegistryToken] }),
          ),
        );
        ```
  
     2. Change the package script to `bun <script>`, without the
        `bun run shell --stage <stage> --` prefix.
     3. If the script reads a value through plain `process.env` or an inline
        `Config` read of a name no definition covers, define it with `Secret`
        in `secrets.ts` and read the definition.
     4. Leave commands outside Effect (shell scripts, build tools) on
        `bun run shell`.
  4. A CI job that ran such a script under `alchemy-shell` runs it directly,
     with the same login variables (`INFISICAL_IDENTITY_ID` and its OIDC
     token, or `INFISICAL_TOKEN`).
  5. Prove it: run `bun run secrets:check --stage <stage>`, then the script. A
     missing value now fails before the script's first step, naming every
     missing definition.
  
  Rollback: remove the layer and restore the `bun run shell --stage <stage> --`
  prefix.

- [`0c65456`](https://github.com/EthanShoeDev/shoemaker/commit/0c65456656a92e56f343817490cb81023ce4e6e2) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.2.0 → 4.2.1
  - `tanstackRouter`: ^1.170.46 → ^1.171.0
  - `expoSdk`: ~58.1.1 → ~58.1.2
  - `@effect/tsgo`: 0.74.4 → 0.76.2
  - `oxlint`, `@oxlint/plugins`: 1.96.0 → 1.97.0 (`@effect/tsgo` 0.76.2 lists it)
  - `oxfmt`: 0.81.0 → 0.82.0
  - `knip`: ^6.51.0 → ^6.55.0
  - `@tanstack/eslint-plugin-query`: ^5.108.4 → ^5.108.7
  - `turbo`: ^2.11.13 → ^2.11.14
  - `tsdown`: ^0.23.8 → ^0.23.9
  - `rulesync`: 43.20.0 → 45.0.0
  - `vite`: ^8.4.1 → ^8.4.2
  - `@tanstack/react-start`: ^1.170.0 → ^1.170.1
  - `@tanstack/router-plugin`: ^1.170.0 → ^1.170.1
  - `@tanstack/react-query`: ^5.108.4 → ^5.108.7
  - `flow-remove-types`: ^2.343.0 → ^2.346.0
  - `expo-router`: ~58.0.34 → ~58.0.35
  - `expo-status-bar`: ~58.0.5 → ~58.0.6
  - `react-native-screens`: ~4.30.1 → ~4.31.0
  - `react-native`: 0.88.1 → 0.88.2
  - `uniwind`: ^1.14.0 → ^1.14.1
  
  `shoemaker-oxlint-config` and `shoemaker-oxlint-plugins` peer on oxlint 1.97.0
  and `@effect/tsgo` 0.76.2, which brings two lint changes:
  
  - `effecttsgo/missed-pipeable-opportunity` also reports nested data-first and
    data-last calls: `Option.getOrElse(Option.map(x, f), g)` becomes
    `x.pipe(Option.map(f), Option.getOrElse(g))`.
  - `effecttsgo/prefer-effect-number` is new: hand-written clamps, sums and
    `n => n + 1` callbacks become their `effect/Number` functions.
  
  Generated code follows both. `shoemaker-spanoptic` moves to `@opentui/core`
  0.9.17.
  
  Existing repos, in order:
  
  1. `bun run shoemaker:sync`, then `bun install`. A version the repo already
     raised past these stays as it is.
  2. `bun run lint:check`. Sync does not rewrite starter files, so an Effect UI
     app's `src/main.ts`, a frontend package's `src/api-client.ts` and the
     repo's own code can fail the two rules above.
  3. Their fixes are suggestions, which `--fix` alone skips. Once those two
     rules are the only ones failing, run oxlint with
     `--fix --fix-suggestions`, then oxfmt, typecheck and run the tests. Fix
     what is left by hand. Undo any `.pipe` put on a deployed Alchemy resource
     (`db.pipe(Cloudflare.D1.QueryDatabase, …)`): its properties are outputs, so
     that compiles and fails when it runs. Write
     `Cloudflare.D1.QueryDatabase(db).pipe(…)`.
  4. Repos with `.rulesync/`: run `bun run agents:sync` and review the diff.
     rulesync 45 writes Codex's `experimentalEnvironment` as `environment_id`.
- Updated dependencies [[`0c65456`](https://github.com/EthanShoeDev/shoemaker/commit/0c65456656a92e56f343817490cb81023ce4e6e2)]:
  - shoemaker-oxfmt-config@0.2.16

## 0.2.15

### Patch Changes

- [`9e772c8`](https://github.com/EthanShoeDev/shoemaker/commit/9e772c8162c9cd55a226577735477686faff6259) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `expoSdk`: ~58.1.0 → ~58.1.1
  - `@effect/tsgo`: 0.74.1 → 0.74.4
  - `oxlint`, `@oxlint/plugins`: 1.95.0 → 1.96.0 (`@effect/tsgo` 0.74.4 lists it)
  - `knip`: ^6.49.0 → ^6.51.0
  - `nx`: ^24.1.0 → ^24.1.1
  - `tsdown`: ^0.23.7 → ^0.23.8
  - `@changesets/changelog-github`: ^2.0.0 → ^2.0.1
  - `@fission-ai/openspec`: 2.2.0 → 2.3.0
  - `vite`: ^8.4.0 → ^8.4.1
  - `@vitejs/plugin-react`: ^6.3.0 → ^6.3.1
  - `expo-router`: ~58.0.33 → ~58.0.34
  
  `shoemaker-oxlint-config` and `shoemaker-oxlint-plugins` peer on oxlint 1.96.0
  and `@effect/tsgo` 0.74.4. oxlint 1.96 adds six `vitest/padding-around-*`
  rules (`all`, `expect-groups`, `describe-blocks`, `before-all-blocks`,
  `before-each-blocks`, `after-each-blocks`); `shoemaker-oxlint-config` turns
  them off with the other padding rules, since blank-line layout is not a lint
  concern. `shoemaker-spanoptic` moves to `@opentui/core` 0.9.13.
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.15

## 0.2.14

### Patch Changes

- [`2e10c0c`](https://github.com/EthanShoeDev/shoemaker/commit/2e10c0c9ebdfca949b7f8826d46578bcc3331468) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Share project MCP servers and skills across Claude Code, Antigravity CLI and
  Codex with `features.agentToolingSync`. Sources live in `.rulesync/`
  (`mcp.jsonc` and `skills/<name>/`). `bun run agents:sync` uses the pinned
  Rulesync to write `.mcp.json`, `.agents/mcp_config.json`, `.codex/config.toml`,
  `.claude/skills/` and `.agents/skills/`. `bun run agents:check` runs in the root
  lint check: it fails on stale harness files and on server IDs that differ
  between the source and any harness (`shoemaker check agent-mcp`). New repos
  with `agents` get it. The Cloudflare observability server moves into a
  shoemaker region of `.rulesync/mcp.jsonc`. `shoemaker doctor` now reads the
  Rulesync source and every harness's MCP config for literal credentials.
  
  A config without the option keeps the previous `.mcp.json` behavior. To adopt it
  in an existing repo:
  
  1. **Config.** In `shoemaker.config.ts`, with `features.agents` on, set
     `features.agentToolingSync: true`.
  2. **Sync.** Run `bunx shoemaker sync`, then `bun install`. Sync writes
     `rulesync.jsonc`, `.rulesync/mcp.jsonc` and the `agents:*` scripts. It
     stops managing `.mcp.json` but leaves the file as it is, for the import.
     If the repo already has a `rulesync.jsonc`, sync reports it: merge
     shoemaker's targets (`claudecode`, `antigravity-cli`, `codexcli`) and
     settings into it, then rerun with `--force rulesync.jsonc`. Do not run
     `bun run agents:sync` yet: it overwrites the harness files you are about to
     import.
  3. **Import.** Do this for each harness that has project MCP servers or skills
     (`claudecode`: `.mcp.json` and `.claude/skills/`; `antigravity-cli`:
     `.agents/mcp_config.json`; `codexcli`: `.codex/config.toml` and
     `.agents/skills/`). Import each one into a scratch folder of its own:
  
     ```sh
     repo=$PWD scratch=$(mktemp -d)
     (cd "$scratch" && "$repo/node_modules/.bin/rulesync" import \
       --targets codexcli --features mcp,skills --output-root "$repo")
     ```
  
     Use `--features mcp` for `antigravity-cli`: its skills are `codexcli`'s.
  4. **Review and merge.** Run `diff -ru .rulesync "$scratch/.rulesync"` for each
     scratch folder, and diff the scratch folders' `mcp.jsonc` against each other.
     - Add each server to `mcpServers` in `.rulesync/mcp.jsonc`, after the
       `shoemaker:end mcp-servers` line, with a comma after each one. Leave out
       `cloudflare-observability`: it is in the region.
     - When harnesses define one server differently, keep the shared fields in
       `mcpServers`, and put a harness's own version under the same ID in its
       `claudecode`, `antigravity-cli` or `codexcli` block. Ask the person when
       it is unclear which definition is right.
     - Move each skill folder into `.rulesync/skills/`, except `openspec-*`
       (shoemaker writes those).
     - Never copy a credential's value: reference it as `${VAR}`, or list it in
       `envVars` for Codex. Never print one.
  5. **Generate.** Run `bun run agents:sync --dry-run`, then `bun run
     agents:sync`. Review the diff of the harness files. Rulesync drops comments
     from `.codex/config.toml`, so move any MCP comments into `.rulesync/mcp.jsonc`.
     Also check that Codex's other settings are still there.
  6. **Check and commit.** `bun run agents:check`, `bunx shoemaker sync --check`
     and `bunx shoemaker doctor` pass. Commit `.rulesync/`, `rulesync.jsonc` and
     the harness files together.
  
  To stop, set `agentToolingSync: false` and sync. The check goes, and every file
  stays. If sync then reports `.mcp.json` as untracked (its formatting differs),
  rerun with `--force .mcp.json`, which keeps every server.

- [`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Replace varlock and secretspec with Alchemy-only secrets (`secrets: 'infisical' | 'none'`)
  and the `alchemy-shell` runner (`bun run shell --stage <stage> -- <command>`).
  
  Migration steps for existing repos:
  
  1. **Config.**
     - If `secrets` is `'varlock'` or `'secretspec'` and `infra` is alchemy with a remote state store (`cloudflare` or `aws`), set `secrets: 'infisical'`.
     - If the repo needs secrets without alchemy, add `infra: { kind: 'alchemy', deploy: 'none', state: 'cloudflare' | 'aws', infisicalProject: '<slug>' }` and set `secrets: 'infisical'`.
     - Otherwise set `secrets: 'none'`.
  2. **Values.** Check that every value in `.env.schema` defaults, `secretspec.toml` defaults or any dotenv file is in Infisical (or is a `Config` default in code for non-secrets). Ask the person to move any that aren't, and never print secret values.
  3. **Delete:**
     - `.env.schema`, `secretspec.toml` and every dotenv file except `.env.example`;
     - the `varlock` / `@varlock/*` dependencies (and catalog entries) and every `varlock` key in `package.json`;
     - `varlockVitePlugin` in any seed Vite config;
     - `APP_ENV` reads;
     - `secretspec` in `nixPackages`;
     - the `varlock` option passed to `shoemaker-oxlint-config`.
  4. **Code.** Replace `import { ENV } from 'varlock/env'`: Effect code reads `Config` (`Config.Redacted` for secrets), and non-Effect code (Vite, Expo, plain scripts) reads `process.env`, which `alchemy-shell` fills.
  5. **Sync.** Run `shoemaker sync`, which rewrites app scripts to `alchemy-shell` and adds the root `shell` script (if any `package.json` reports a conflict from step 3, merge it or re-run with `--force '**/package.json'`). Then run `bun install`.
  6. **Check.** Run `shoemaker doctor` until it passes. If the alchemy profile has no Infisical login, set it up with the command `stacks/infisical.ts` names.
  7. **Prove it.** Run `bun run shell -- true`. The runner prints `Loaded <n> values for stage <stage>`; a count of 0 means the stack loaded nothing. It never prints values.

- [`eb78f35`](https://github.com/EthanShoeDev/shoemaker/commit/eb78f35b7f655e9d29e20626dd7278dd12638ff5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Four fixes found while moving an Effect UI site on a custom domain to
  Cloudflare deploys with `infra.ci`:
  
  - `stacks/github.ts` and README no longer say Cloudflare OAuth can't mint
    tokens. It can, with the "Account API Token Provisioning" scope, which
    alchemy's Basic Scopes leave out. The profile that runs `infra:github` needs
    OAuth with All Scopes (or Custom Scopes with that one ticked), or an API
    token with API Tokens Write.
  - When an app has a `domain`, the CI deploy token gets a second policy: Zone
    Read, Workers Routes Write and DNS Write on the account's zones. Without it,
    the first CI deploy can't find the zone or attach the custom domain. A
    comment now marks which account groups every deploy needs and which only
    hand-added KV, R2, D1, Queues or Pages resources need.
  - Changing an app's `kind` swaps its starter files. The lock records each
    app's kind. Sync replaces starter files nobody edited, writes deleted ones
    again, removes the old kind's untouched files the new kind lacks, and
    reports edited ones as conflicts (`--force` replaces them). Doctor flags a
    kind change that hasn't been synced.
  - `shoemaker doctor` and `adopt` name gitignored folders holding TypeScript
    outside `.external/`. The root typecheck and lint read them on your machine
    only, so CI passes while local runs fail.
  
  `stacks/github.ts` is a starter file, so sync doesn't rewrite it. In a repo
  with a Cloudflare `infra.ci`:
  
  1. In `stacks/github.ts`, replace the comment that begins "The profile's
     Cloudflare login must be an API token" with:
  
     ```ts
     // The profile's Cloudflare login must be able to create API tokens: OAuth
     // with the "Account API Token Provisioning" scope (All Scopes, or Custom
     // Scopes with it ticked; Basic Scopes leave it out), or an API token with
     // API Tokens Write. Without it, DeployToken fails with "Unauthorized to
     // access requested resource": re-authorize with
     // `bunx alchemy profile edit --reconfigure Cloudflare`.
     ```
  
  2. If any app in `shoemaker.config.ts` has a `domain`, add this entry after
     the existing one in `DeployToken`'s `policies` array:
  
     ```ts
     // The apps' custom domains, on every zone of the account. Replace
     // `zone.*` with `zone.<zone id>` to limit it to one zone.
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
  
  3. If `bun run infra:github` has failed with "Unauthorized to access
     requested resource", run
     `bunx alchemy profile edit --reconfigure Cloudflare`, choose OAuth, then
     All Scopes (or Custom Scopes with "Account API Token Provisioning").
  4. Run `bun run infra:github` from your machine so the token gets the new
     policy, then watch the next CI deploy. If it fails on a permission, the
     error names the group to add to the zone policy.
  5. Move any gitignored reference clones that hold TypeScript into
     `.external/` (and gitignore `.external/`). `shoemaker doctor` lists them.

- [`e2c55aa`](https://github.com/EthanShoeDev/shoemaker/commit/e2c55aa28cbad810f40be70224c7e5fb0923c0a4) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Drop the `foldkit` app kind. Effect UI (`effect-ui`) replaces it: it ships in
  `effect`, takes the same `rendering` and `domain` options, and deploys the
  same way. The wizard no longer offers Foldkit, `adopt` leaves a Foldkit app
  out of the config it writes, and the Foldkit pins, generator and
  `foldkit-rendering` doctor check are gone. A config that still has
  `kind: 'foldkit'` stops `sync` and `doctor` with `RetiredAppKind`, naming
  the app.
  
  Sync can't port an app's code, so a repo with a Foldkit app moves by hand.
  For each Foldkit app (`apps/<name>`):
  
  1. Read the Effect UI guide that ships with `effect`
     (`node_modules/effect/AGENTS.md`, "Building user interfaces with
     `effect/ui`", and the topic guides it links) before changing code.
  2. In `shoemaker.config.ts`, change the app's `kind` from `'foldkit'` to
     `'effect-ui'`. Keep its `rendering` and `domain`.
  3. Run `bunx shoemaker@latest sync`. It rewrites the app's owned files
     (`vite.config.ts`, `vitest.config.ts`, `tsconfig.json`) for Effect UI and
     swaps its starter files: untouched Foldkit starters are replaced or
     removed, and edited ones are reported as conflicts. Leave the conflicts
     for now; sync keeps reporting them until step 6.
  4. Port the app's code to Effect UI, using the new starter files (`App.ts`,
     `routes.ts`, `entry.client.ts` and `entry.server.ts`, or `Counter.ts` and
     `main.ts` for a SPA) as the pattern:
     - `defineMessageUnion` becomes `UiSchema.TaggedEnum`, and the Model a
       `Schema.Struct` given to `Html.component({ name, props, model,
       message })`.
     - `update` becomes `.make({ init, update, view, subscriptions, head })`,
       with one handler per message tag that returns `$.evolve({ … })`, adds
       Commands with `.run(…)`, or returns `$.model` unchanged.
     - `Command.define` becomes `Command.Service` (for a body that needs a
       service, implemented with `toLayer` and provided with
       `Component.provide`) or `Command.make`. A Command that can fail is
       issued through `Command.match`.
     - `Subscription.make` becomes the component's `subscriptions`, returning
       a list in which `false` turns one off.
     - The view's `h.div([h.Class('…'), h.OnClick(m)], [children])` becomes
       `h.div.class('…').on('click', m).children(…)`; keyed rows use
       `.key(id)`; the document title moves to `head` (`Head.title(…)`).
     - `Runtime.run` and `Runtime.makeApplication` become
       `BrowserHost.mount(Component, props, element)` (SPA) or
       `HtmlHydrate.hydrate` with `src/entry.server.ts` (server-rendered), as
       the starter entries do. Flags become the root component's props.
     - `@alchemy.run/domain/Foldkit` becomes `@alchemy.run/domain/EffectUI`:
       `DomainEffectUI.make(Api)` gives each Api command a `Command.Service`
       and each View `watch`/`events` Subscriptions; provide its `layer`
       where the app mounts.
     - `foldkit/story` tests become `Story` (from `effect/ui/testing`) and
       `HtmlScene` (from `effect/ui/html/testing`) tests: `Story.make`, then
       `send`, `resolve` or `fail`, and read `s.model`.
  5. Remove Foldkit from the app's `package.json` (`foldkit`,
     `@foldkit/vite-plugin`, `@foldkit/devtools`, `happy-dom` if only the
     Foldkit tests used it, and `@effect/platform-browser` if nothing imports
     it), and from the root `package.json` catalog and `overrides`. Sync
     merges into these files and never removes a key. Then run `bun install`.
  6. Resolve the conflicts from step 3: keep your ported files, then run
     `bunx shoemaker@latest sync --force 'apps/<name>/**'` only for starters
     you want replaced by the Effect UI ones. Run sync again until it reports
     no conflicts for the app.
  7. `alchemy.run.ts` is a starter file, so sync doesn't change its site. Swap
     `Cloudflare.Website.Foldkit('<Id>', { rootDir, domain })` for what a new
     Effect UI app gets. Server-rendered:
  
     ```ts
     const site = yield* Cloudflare.Website.StaticSite('<Id>', {
       cwd: path.resolve(import.meta.dirname, 'apps/<name>'),
       command: 'bun run build',
       outdir: 'dist/client',
       main: path.resolve(import.meta.dirname, 'apps/<name>/src/worker.ts'),
       domain: host('<domain>'), // only if the app has one
     });
     ```
  
     A SPA uses `outdir: 'dist'` and
     `assets: { notFoundHandling: 'single-page-application' }` instead of
     `main`. On AWS, `AWS.Website.Foldkit` becomes `AWS.Website.StaticSite`
     with `path`, `build: { command: 'bun run build', output: 'dist/client' }`
     and `errorPage: '404.html'` (a SPA: `output: 'dist'` and `spa: true`).
     If no site needs `@alchemy.run/frontend-frameworks` any more (no
     TanStack Start app), remove it from the root `package.json`.
  8. Run `bun run typecheck`, `bun run test` and `shoemaker doctor` until they
     pass, then `bun run build` in the app.

- [`eb78f35`](https://github.com/EthanShoeDev/shoemaker/commit/eb78f35b7f655e9d29e20626dd7278dd12638ff5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Effect 4.2.0, with Alchemy and Effect UI from npm:
  
  - Every Effect package moves to 4.2.0.
  - Effect UI ships inside `effect` (`effect/ui`, `effect/ui/html`,
    `effect/ui/kit`), so new apps depend on no `@effect/ui` snapshot.
    `@effect/ui-native` and `@effect/ui-devtools` come from npm at `effect`'s
    version, and the root overrides hold them there with the rest of the Effect
    family. The generated AGENTS.md points agents at the Effect UI guide in each
    app's `node_modules/effect/AGENTS.md`.
  - Alchemy comes from npm: every `alchemy` and `@alchemy.run/*` package at
    `2.0.0-beta.88`, and the `@distilled.cloud/*` SDKs at `1.0.0-rc.23`. No
    more pkg.alchemy.run preview builds that disappear a week after `main`
    moves. Packages a repo added itself (`@alchemy.run/sql`) are held to the
    same release.
  
  Sync rewrites the manifests, configs, catalog and overrides. Effect UI
  starter files are yours, so their imports move by hand. In a repo with an
  Effect UI app:
  
  1. Run `bunx shoemaker@latest sync`, then `bun install`.
  2. In every Effect UI app, move imports from the `@effect/ui` snapshot to
     `effect`, leaving `@effect/ui-native` and `@effect/ui-devtools` as they
     are:
     - `'@effect/ui'` → `'effect/ui'`
     - `'@effect/ui/<path>'` → `'effect/ui/<path>'` (for example
       `'@effect/ui/html/HtmlServerHttp'` → `'effect/ui/html/HtmlServerHttp'`)
     - `'@effect/ui-kit'` → `'effect/ui/kit'`
     - `'virtual:@effect/ui/document'` → `'virtual:effect/ui/document'`
     - `/// <reference types="@effect/ui/html/HtmlServerViteDocument" />` →
       `/// <reference types="effect/ui/html/HtmlServerViteDocument" />`
  
     To find them: `grep -rnE "@effect/ui(['\"/]|-kit)" apps packages --include='*.ts' --include='*.tsx'`.
  3. Delete `@effect/ui` and `@effect/ui-kit` from each Effect UI app's
     `package.json`, the root `package.json` catalog and its `overrides`. Sync
     merges into those files and never removes a key, so they stay until you
     do. Then run `bun install` again.
  4. Run `bun run typecheck` and fix what Effect 4.2 changed in your own code.
     Ones this repo hit: `Yaml.parse` returns a `Result`, as `Json5.parse` and
     `Toml.parse` already did, rather than throwing; `FileSystem.glob` takes a `PathFilter`
     (`PathFilter.select([pattern, PathFilter.exclude('**/dist')], { dot: true })`)
     instead of `dot`/`exclude` options; every `SqlClient` now has `batch`.
  5. Run `bun run effect-versions:check`. If a package still resolves an
     older `@effect/*`, add it to the root `overrides` at
     `effect`'s version, as the check says, and run `bun install`.

- [`5190085`](https://github.com/EthanShoeDev/shoemaker/commit/5190085f7203332393f959187271e52610e7f5b9) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Fixes for repos with Effect UI apps.
  
  - `effect-versions:check` leaves the `@effect/ui*` snapshots out. It read a
    pkg.pr.new URL as a version, so every report noted `@effect/ui` as "not on
    effect 4.x", and a snapshot whose commit SHA reads as a 4 (`4a1b…`) would
    have failed the check. Lockfile entries whose version is a URL now parse to
    the right package name.
  - `oxfmt.config.ts` sets `tailwindStylesheet` from the first TanStack Start
    or Effect UI app, not only TanStack Start, and `.vscode/extensions.json`
    recommends the Tailwind extension for both. oxfmt sorts classes in plain
    calls (`cn`, `clsx`, `cva`); it doesn't sort Effect UI's `h.div.class(…)`
    yet.
  
  `bunx shoemaker@latest sync` picks both up.

- [`7f80ef9`](https://github.com/EthanShoeDev/shoemaker/commit/7f80ef97433710ca0df08f50130caefd253c35d1) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Three fixes for repos that stray from the generated defaults:
  
  - Sync pins every Alchemy package a repo depends on to the one preview
    commit, in the root catalog and `overrides`. That includes ones the repo
    added itself, such as `@alchemy.run/sql`, `@alchemy.run/domain` or a
    `@distilled.cloud` SDK. Before, only the ones shoemaker installs were
    pinned, and bun could install two builds of the rest.
  - New `infra.profile`: the `infra:*` scripts and `infra:github` run under
    that alchemy profile (`--profile`), and CI never names one. Since 0.2.13
    the scripts no longer run inside `varlock run`, and alchemy reads
    `ALCHEMY_PROFILE` only from the shell, so setting it in `.env.local`
    stopped working. The env schema no longer lists it.
  - `infra.ci` no longer requires `ci: 'github'`. A repo with its own CI gets
    `stacks/github.ts`, the CI Infisical identity, the `/ci` folder and
    creating the Infisical project, and deploys from its own workflow. The
    deploy workflow still comes only with `ci: 'github'`.
  
  A repo that worked around these by hand:
  
  1. Run `bunx shoemaker@latest sync`, then `bun install`. Check that
     `bun.lock` has one build of each `@alchemy.run/*` package, and delete any
     Alchemy entry you added to `overrides` by hand that sync now writes.
  2. If `.envrc` or your shell sets `ALCHEMY_PROFILE` only for this repo's
     scripts, set `infra.profile` in `shoemaker.config.ts` to that profile
     instead, sync, and restore `.envrc` to what sync writes (`use flake`).
     Remove `ALCHEMY_PROFILE` from `.env.local`; nothing reads it there.
  3. If the repo has its own CI and wrote `stacks/github.ts` by hand, set
     `infra.ci: { repository: 'owner/name' }`, keep `ci: 'none'`, and sync.
     Sync seeds `stacks/github.ts` only when the file is missing, so to take
     the generated stack, move yours aside first and port anything it adds.
     Before deploying it, plan it from a workstation
     (`alchemy plan --config stacks/github.ts --stage prod`) and check that it
     updates the resources your stack made rather than replacing them.

- [`c6ac2e9`](https://github.com/EthanShoeDev/shoemaker/commit/c6ac2e9ae2e3b13ad74a54f52d74632aa524a312) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `stacks/github.ts` creates Infisical's `/ci` folder itself. Alchemy's
  `Infisical.Secret` writes only into a folder that exists, and Alchemy has no
  folder resource, so since 0.2.13 the Cloudflare credentials stack failed at
  its two `/ci` secrets until you made the folder by hand.
  
  - `shoemaker-alchemy/infisical` has `Infisical.Folder`
    ([alchemy-run/alchemy#2206](https://github.com/alchemy-run/alchemy/issues/2206)).
    Its `secretPath` is the `path` to give a secret in it, so the secret is
    written after the folder. Renaming it keeps what is in it; deleting it
    deletes everything in it.
  - With `infra.ci`, Cloudflare and a secrets manager, the generated
    `stacks/github.ts` declares the `prod` folder `/ci` and writes
    `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to its `secretPath`. A
    repo whose `infra.infisicalProject` is a project UUID now installs
    `shoemaker-alchemy` for the folder too.
  
  Sync never rewrites `stacks/github.ts`. In a repo that has one with the two
  `/ci` secrets:
  
  1. Run `bunx shoemaker@latest sync`, then `bun install`. `package.json` now
     lists `shoemaker-alchemy` and `@distilled.cloud/infisical`.
  2. In `stacks/github.ts`, if it doesn't have them yet, add
     `import * as ShoemakerInfisical from 'shoemaker-alchemy/infisical';` and
     `ShoemakerInfisical.providers()` to the stack's `providers`, next to
     `Infisical.providers()`.
  3. Before the two `Infisical.Secret`s, declare the folder:
  
     ```ts
     const ciFolder = yield* ShoemakerInfisical.Folder('CiFolder', {
       project,
       environment: 'prod',
       name: 'ci',
     });
     ```
  
     Then change both secrets' `path: '/ci'` to `path: ciFolder.secretPath`.
  4. Plan it from a workstation:
     `bunx alchemy plan --config stacks/github.ts --stage prod` (add
     `--profile <name>` if `infra.profile` is set). Expect one new
     `Infisical.Folder`. The two secrets may show as replaced, because their
     path isn't known until the folder exists; the replacement keeps the same
     Infisical rows.
  5. Run `bun run infra:github`. If you made `/ci` by hand, the deploy fails
     with `OwnedBySomeoneElse` on the folder: run
     `bun run infra:github --adopt` once, and the stack takes it over.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.14

## 0.2.13

### Patch Changes

- [`8ffe21c`](https://github.com/EthanShoeDev/shoemaker/commit/8ffe21cbe44165fb994386b54b7c310395e89f08) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Alchemy stacks read Infisical themselves, through `@alchemy.run/infisical`,
  and GitHub no longer holds an Infisical credential.
  
  - Every Alchemy package now comes from the pkg.alchemy.run preview build of one
    alchemy `main` commit (`970583f`), not npm: the stacks need
    `Infisical.ProjectIdentity`, `Infisical.Secret` and `GitHub.Secrets`, which
    no release has yet. Root `overrides` hold each one to that build, and the
    weekly version update moves them. A preview is deleted about a week after
    `main` moves on, so sync a repo that sat idle before deploying it.
  - With alchemy and a secrets manager, the new `infra.infisicalProject` (the
    Infisical project's UUID; `init` asks, or `--infisical-project`) is written
    to the owned `stacks/infisical.ts`. `alchemy.run.ts` takes
    `secrets: stageSecrets` from it: stage `prod` reads Infisical's `prod`
    environment, every other stage `dev`. `stacks/infisical-guard.ts` refuses
    any Infisical login that would not reach `INFISICAL_DOMAIN`.
  - The `infra:*` scripts call alchemy directly, no longer inside `varlock run` or
    `secretspec run`, and the secretspec-only `alchemy` script is gone.
  - On a workstation alchemy logs in through your alchemy profile:
    `alchemy profile edit --add Infisical --method universal-auth --set clientId=env:INFISICAL_CLIENT_ID --set clientSecret=env:INFISICAL_CLIENT_SECRET --set apiBaseUrl=env:INFISICAL_DOMAIN`.
  - With `infra.ci`, `stacks/github.ts` creates the Infisical identity CI logs
    in as with GitHub's OIDC token (`viewer`, bound to this repository), and
    writes `INFISICAL_IDENTITY_ID` and `INFISICAL_API_URL` as Actions secrets.
    On Cloudflare, it writes the deploy token and account ID into Infisical
    (`prod`, folder `/ci`) instead of GitHub. `deploy.yml` passes only those two
    secrets, requests `id-token: write`, and checks only Infisical's and GitHub's
    credentials before deploying.
  - `doctor` (`alchemy-secrets`) reports a repo that hasn't moved.
  
  `sync` rewrites `stacks/infisical.ts`, `stacks/infisical-guard.ts`, the
  scripts, the root overrides and `deploy.yml`, but never `alchemy.run.ts` or
  `stacks/github.ts`. Synced alone, deploys would run without their secrets,
  and CI would expect secrets nothing has written yet. In a repo with alchemy
  and a secrets manager, a coding agent does the rest, in this order. Steps
  marked **user** need the user's Infisical and GitHub access: ask, and wait.
  
  1. **User**: create (or pick) the repo's Infisical project, and add the
     Infisical login to the alchemy profile with the command above. Run
     `alchemy profile show` and check that the Infisical entry's `apiBaseUrl`
     is the self-hosted instance. Do not print or write the URL anywhere. With
     `infra.ci`, the user's own Infisical identity also needs project rights to
     manage machine identities and write secrets.
  2. **User** (with `infra.ci` on Cloudflare): create the folder `/ci` in the
     project's `prod` environment.
  3. Add `infisicalProject: '<project uuid>'` under `infra` in
     `shoemaker.config.ts`, then run `bunx shoemaker@latest sync` and
     `bun install`.
  4. Before committing, edit the two seeds:
     1. In `alchemy.run.ts`, import `stageSecrets` from `./stacks/infisical.ts`
        and add `secrets: stageSecrets,` to the Stack's options, after `state`.
     2. With `infra.ci`, copy `stacks/github.ts` aside, then run
        `bunx shoemaker@latest sync --force stacks/github.ts` to regenerate it.
        Carry over from the copy anything the repo added by hand, and keep the
        stack name and the cloud resources' logical IDs (`DeployToken`,
        `GitHubOidc`, `GitHubActionsRole`) so their state carries over.
  5. Run the repo's lint, typecheck and `bunx shoemaker doctor`; `alchemy-secrets`
     must pass.
  6. **User**: run `bun run infra:plan` to see that the Stack loads its secrets.
     With `infra.ci`, run `bun run infra:github` **before pushing**. It creates
     the CI identity, its two Actions secrets and the `/ci` values. It also
     deletes the Actions secrets the old stack wrote and the new one doesn't
     (`INFISICAL_CLIENT_ID`, `INFISICAL_CLIENT_SECRET`, `INFISICAL_DOMAIN`, and on
     Cloudflare with a secrets manager `CLOUDFLARE_API_TOKEN` and
     `CLOUDFLARE_ACCOUNT_ID`). Until the next step lands, the old `deploy.yml`
     can't deploy.
  7. Commit and push, and watch the first deploy. Then check the repository's
     Actions secrets: any of those names that's still there was added by hand
     and can be deleted.
  
  To go back, revert the commit and run `bun run infra:github` again from the
  reverted tree.

- [`982e3d2`](https://github.com/EthanShoeDev/shoemaker/commit/982e3d23126fe8286f13011534d54bdf009f1fe5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New package: `shoemaker-alchemy`, Alchemy resources upstream doesn't ship
  yet, each written as upstream would and deleted once it does. First:
  `Infisical.Project` from `shoemaker-alchemy/infisical`
  ([alchemy-run/alchemy#2206](https://github.com/alchemy-run/alchemy/issues/2206)).
  It is released with the CLI and the config packages, at their version.
  
  Generated repos with a CI deploy now create their Infisical project:
  `stacks/github.ts` makes it at `infra.infisicalProject`'s slug, with delete
  protection on, before the CI identity. `infra.infisicalProject` takes a slug
  (the wizard offers the repo's name) or, as before, a UUID; with a UUID the
  stack uses that project as is. The profile's Infisical identity needs
  permission to create projects, and becomes the new project's admin.
  
  Existing repos keep working unchanged: their config names a UUID. To let
  `stacks/github.ts` own an existing project instead:
  
  1. In Infisical, open the project's settings and copy its slug.
  2. Set `infra.infisicalProject` in `shoemaker.config.ts` to that slug, then
     run `bun run shoemaker:sync` and `bun install`. Sync adds
     `shoemaker-alchemy` and `@distilled.cloud/infisical` to `package.json`.
  3. In `stacks/github.ts` (sync never rewrites it):
     - add `import * as ShoemakerInfisical from 'shoemaker-alchemy/infisical';`;
     - add `ShoemakerInfisical.providers()` to the `Layer.mergeAll(...)` in
       `providers`;
     - replace `const project = yield* infisicalProject;` with
       `const slug = yield* infisicalProject;`, and after the line reading
       `INFISICAL_DOMAIN` add:
  
       ```ts
       const { id: project } = yield* ShoemakerInfisical.Project('Project', {
         slug,
         deleteProtection: true,
       });
       ```
  4. Deploy it once with `bun run infra:github --adopt`: the project already
     exists, and Infisical projects carry no owner tag, so alchemy asks before
     taking it over. Later deploys need no flag.

- [`8ffe21c`](https://github.com/EthanShoeDev/shoemaker/commit/8ffe21cbe44165fb994386b54b7c310395e89f08) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Two new app kinds on [Effect UI](https://github.com/Effect-TS/ui), the Effect
  team's frontend framework:
  
  - `effect-ui`: a web app on `@effect/ui/html`. It takes `rendering` and
    `domain` as a Foldkit app does. With `ssr` (the default), `vite build`
    prerenders the server entry's paths and emits a web handler. On Cloudflare a
    Worker serves that handler behind the built files, and on AWS the site is
    static.
  - `effect-ui-native`: an iOS and Android app on `@effect/ui-native`, an Expo
    dev-client project that renders with no React. It gets everything an `expo`
    app does, `androidRelease` included.
  
  Effect UI isn't on npm. Every `@effect/ui*` package is a pkg.pr.new snapshot
  of one commit, and the root `package.json` overrides `@effect/ui` (and
  `@effect/ui-kit`, devtools' peer) to it. The wizard now lists Effect UI before
  Foldkit, which it calls legacy. `adopt` and `doctor` know both kinds, and
  `shoemaker-oxlint-config` gains an `effectUi` flag.
  
  Existing repos change only when they add one of these apps. One exception: a
  repo with two apps that ship Android releases now keeps their identical
  `android-release.ts` helpers out of jscpd.

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `tmp/` stays out of every check. The root `tsconfig.json` excludes `tmp`,
  `dist` and `coverage`: `tsc` doesn't read `.gitignore`, so the root
  `typecheck` was type-checking clones left in `tmp/`. oxlint, oxfmt, knip and
  jscpd now ignore `**/tmp/**` explicitly instead of only through `.gitignore`.
  `shoemaker sync` rewrites `tsconfig.json` and `.jscpd.json`.

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Preview builds: every push to `main` and every pull request now publishes
  installable builds of every `shoemaker-*` package to
  `https://shoemaker-pkg.ethanshoe.dev`, so a repo can try a change before it is
  released. Pin each package's content URL in the root `overrides`, all from one
  tag; the README's "Preview builds" section shows how. Nothing changes in npm
  releases or in what `sync` writes.
- Updated dependencies [[`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da)]:
  - shoemaker-oxfmt-config@0.2.13

## 0.2.12

### Patch Changes

- [`5f19488`](https://github.com/EthanShoeDev/shoemaker/commit/5f194885d109a9578869db35248c339a544cb4ed) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `oxfmt`: 0.80.0 → 0.81.0
  - `foldkit`: ~0.171.0 → ~0.171.1
  - `@foldkit/devtools`: ~0.171.0 → ~0.171.1
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.12

## 0.2.11

### Patch Changes

- [`bb8f56e`](https://github.com/EthanShoeDev/shoemaker/commit/bb8f56e4d2016e82cca71116d50e75528b60e4e5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Every TypeScript file in a generated repo is typechecked and linted wherever
  it sits:
  
  - The root tsconfig includes every folder outside `apps/` and `packages/`,
    not just top-level `*.ts`. Root lint covers the same files, and so do the
    root typecheck and lint cache inputs.
  - Each package's tsconfig takes its whole folder except build output, not
    just `src/`, `test/` and `scripts/`.
  - `shoemaker check ts-coverage` (`bun run ts-coverage:check`, part of the root
    lint checks, and a doctor check) fails on any tracked TypeScript file no
    tsconfig includes.
  
  Alchemy follows its docs more closely:
  
  - `infra:deploy`, `infra:plan` and `infra:destroy` target stage `prod`, and
    `infra:dev` targets `dev`, instead of alchemy's per-user `live_$USER` and
    `dev_$USER`.
  - `infra:deploy` no longer asks to confirm; `infra:destroy` still does.
  - On AWS, the app Stack layers `AWS.providers()` under the other providers
    instead of merging them in parallel.
  - A Foldkit `domain` is bound only on `prod`; other stages get
    `<stage>.<domain>`.
  - `infra.ci: { repository: 'owner/name', previews? }` adds the CI deploy from
    alchemy's CI guide:
    - `stacks/github.ts`, a credentials stack you deploy with
      `bun run infra:github`
    - `.github/workflows/deploy.yml`, which deploys `prod` after CI passes, and
      with `previews` (default on) a `pr-<number>` stage per pull request,
      destroyed when it closes
    - a pull-request comment with the preview's URLs
  - `init` asks for it when infra and CI allow it, or takes `--ci-deploy
    owner/name` and `--no-previews`; `adopt` reads it from `stacks/github.ts`.
  - AGENTS.md tells agents that new folders need no config, and that generated
    tooling never justifies moving the user's files.
  
  `sync` rewrites the tsconfigs, root scripts, knip region, task inputs, the
  workflows and the AGENTS.md region. A coding agent finishes the rest in the
  existing repo:
  
  1. Run `bunx shoemaker sync`, then the repo's lint and typecheck. Fix each file
     the wider checks now report, or delete it if it is dead code. Files outside
     `src/`, `test/` and `scripts/` were never checked before, so expect errors
     there.
  2. The stage moved from `live_<user>` to `prod`. Before the next
     `infra:deploy`, list what the old stage holds, read-only:
     `bun run alchemy state list` (with the repo's `--backend` and `--profile`).
     Show the user, and ask before running
     `bun run alchemy destroy --stage live_<user>`. If the user wants to keep
     the old stage's resources (a domain or data), stop and ask how to move
     them; do not destroy them.
  3. To deploy from GitHub Actions:
     1. Add `ci: { repository: '<owner>/<name>' }` under `infra` in
        `shoemaker.config.ts` and run `bunx shoemaker sync`, which writes
        `stacks/github.ts`, `deploy.yml` and `infra:github`.
     2. If the repo already has a hand-written credentials stack (for example
        a root `alchemy.github.ts`), move its resources into
        `stacks/github.ts`, keeping its stack name and logical IDs so its state
        carries over. Then delete the old file, its script, and any
        hand-written deploy workflow.
     3. Ask the user to run `bun run infra:github`. It uses their alchemy
        profile and real credentials, so never run it yourself.
  4. `alchemy.run.ts` is a starter file, so sync leaves it alone. Compare it with
     a fresh one (`bunx shoemaker init --yes --no-git` with the same answers,
     in a temporary directory) and port these by hand:
     - the `host(...)` domain binding, if a Foldkit app has a `domain`
     - the `GitHub.Comment` preview block, if previews are on
     - `Layer.provideMerge(AWS.providers())`, if the Stack merges AWS with
       another provider

- [`0cdc36c`](https://github.com/EthanShoeDev/shoemaker/commit/0cdc36cf6ce021d3c8538ec75b83410aa8d27357) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - CI runs in the flake's dev shell. The setup action installs Nix and enters the
  default dev shell instead of installing bun alone, so CI gets the same bun,
  node, `nixPackages` (ffmpeg, say) and shellHook environment as `nix develop`.
  Before, anything listed in `nixPackages` was missing in CI, and code that
  needed it could pass there without running. The bun pin is now in two places
  (`packageManager` and the flake), and the Android release job uses the Nix
  from the setup action. The setup action caches the Nix store for each job,
  keyed on the repo's nix files. Only runs on the default branch save the cache,
  and pull requests restore it, so a warm run downloads nothing.
  
  `sync` rewrites the setup action, so a repo picks this up with no steps of its
  own. Before you sync, check the hand-written part of `flake.nix`'s shellHook,
  because it now runs in CI too. A command that needs a terminal, local files or
  credentials has to skip CI, for example with `if [ -z "$CI" ]; then … fi`.

- [`f11b19f`](https://github.com/EthanShoeDev/shoemaker/commit/f11b19f5b005afcbe6b5659b7da2005202996237) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The credential that opens the secrets store (`INFISICAL_CLIENT_ID` and
  `INFISICAL_CLIENT_SECRET`) comes from the environment only. `doctor`
  (`secrets-backend`) now fails when a dotenv file holds it, even encrypted with
  `varlock encrypt`, and AGENTS.md no longer offers that route.
  
  Public repos use the self-hosted Infisical too, not just private ones: its URL
  comes from `INFISICAL_DOMAIN`, which every machine sets, so no repo contains it.
  AGENTS.md, the `.env.schema` and `secretspec.toml` headers and doctor's fixes
  say so.
  
  `sync` rewrites the AGENTS.md rule and the file headers. A repo that followed the earlier advice
  and keeps the credential in a file needs these steps:
  
  1. Run `bunx shoemaker doctor` and find the `secrets-backend` finding that
     names the file holding the store's credential.
  2. Ask the user to set each variable it names in their environment (their
     shell profile or a password manager's shell integration, outside the repo).
     Do not print or copy the values yourself.
  3. Check that `varlock load` resolves every variable from a new shell.
  4. Have the user delete those lines from the file, and delete the file if
     nothing is left in it.

- [`ff08080`](https://github.com/EthanShoeDev/shoemaker/commit/ff08080c6a03081efe2cdcc2e509b4153d0c6536) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `@tanstack/react-start`: ^1.169.7 → ^1.170.0
  - `@tanstack/router-plugin`: ^1.169.0 → ^1.170.0
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.11

## 0.2.10

### Patch Changes

- [`0d0c717`](https://github.com/EthanShoeDev/shoemaker/commit/0d0c7179578fc965546c8d3a41f4397aa4e4b174) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `jsonc-parser` is gone: Effect's `Json5` parses JSONC, and `check --fix`
  edits package.json through the merge `sync` uses. A fixed package.json keeps
  its key order, indent and line endings, but comes out in `JSON.stringify`
  layout, without any comments it had.
  
  `--force` globs use Effect's `Glob`, so `{a,b}` and `[...]` now work; a path
  with literal brackets needs them escaped (`app/\[id].tsx`). Version comparisons
  use `SemVer`, which orders prereleases.

- [`97d8bef`](https://github.com/EthanShoeDev/shoemaker/commit/97d8bef965aaf85c7e42cfd3e3ffcb9281f33218) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated env vars and `shoemaker.lock.jsonc` sort by code unit instead of the
  machine's locale. The next `shoemaker sync` reorders the lock once, and
  `.env.schema` or `secretspec.toml` where the two orders differ
  (`MOBILE_ANDROID_KEYSTORE` now comes before `MOBILE_ANDROID_KEY_ALIAS`); until
  then `sync --check` can report those files as drift.

- [`036f6d2`](https://github.com/EthanShoeDev/shoemaker/commit/036f6d2065e3e02909904035de4b5c645058fad5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `features.openspec` sets up [OpenSpec](https://github.com/Fission-AI/OpenSpec):
  `openspec/`, the pinned CLI (a root devDependency, and `openspec` in the dev
  shell), and its agent skills in `.agents/skills` and `.claude/skills`. Sync
  writes the skills, so none go in the home directory, where agents in projects
  that don't use OpenSpec would load them. New repos get it unless `openspec` is
  left out of `--extras`; a config without the key leaves it off. `doctor` checks
  repos that have an `openspec/config.yaml`.
  
  AGENTS.md's tooling region says skills, commands, plugins and MCP servers are
  project-local.
  
  To turn it on in an existing repo:
  
  1. Set `openspec: true` under `features` in `shoemaker.config.ts`, and commit.
  2. Run `bun run shoemaker:sync`. If the repo already had OpenSpec skills, they
     are reported as untracked: compare them with `--dry-run`, then run
     `bun run shoemaker:sync --force '.agents/skills/openspec*/**' --force '.claude/skills/openspec*/**'`.
     Symlinks `openspec init` made in `.claude/skills` can stay: sync reads
     through them.
  3. If `openspec/config.yaml` already existed, make sure it says
     `skillsScope: project`.
  4. If `flake.nix` installs OpenSpec another way (a flake input or package),
     remove that and run `nix flake lock`. The dev shell's `openspec` now runs
     the one in `node_modules`.
  5. Remove ignore entries for `openspec/**` that repeat the generated ones, then
     `bun install` and run `lint:check`.
  6. If `~/.agents/skills` or `~/.claude/skills` has `openspec*` folders, remove
     them once every repo using OpenSpec has its own skills.

- [`2485944`](https://github.com/EthanShoeDev/shoemaker/commit/24859442a6d3a873cb78fd860f75d5bacd08128f) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Secret values come from a remote store, never from a local file, gitignored or
  not. The generated AGENTS.md, `.env.schema` and `secretspec.toml` say so and
  carry the Infisical setup for private repos, whose URL comes from
  `INFISICAL_DOMAIN`. The new `secrets-backend` doctor check fails on a secrets
  manager with no remote backend, a local secretspec provider, or a secret left
  in `.env`, `.env.local` or a stage's dotenv file (`.env.production.local`; not
  `.env.test`).
  
  In an existing repo, after `shoemaker sync`:
  
  1. Run `bunx shoemaker doctor` and read the `secrets-backend` findings. They
     name variables, never values.
  2. Pick the store: the user's self-hosted Infisical for a private repo, any
     remote store for a public one. If `INFISICAL_DOMAIN` is unset, ask the user
     for it and have them set it in their environment. Never write the URL into a
     public repo.
  3. Add the plugin or provider the way the comment at the top of `.env.schema`
     or `secretspec.toml` shows. With varlock, install the plugin first
     (`bun add -d @varlock/infisical-plugin`, then `bun run catalog:fix`).
  4. Ask the user to put each named value in the store. Do not print or copy
     values yourself.
  5. Check that `varlock load` or `secretspec check` resolves every variable,
     then have the user delete the values from the local files.
  6. Keep only the credential that opens the store on the machine, in its
     environment or encrypted with `bunx varlock encrypt --file .env.local`.

- [`e8b9b09`](https://github.com/EthanShoeDev/shoemaker/commit/e8b9b09d1c40e5b6ce487d02096b00907451772e) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.1.5 → 4.1.7
  - `expoSdk`: ~58.0.26 → ~58.1.0
  - `@effect/tsgo`: 0.73.4 → 0.74.1
  - `oxlint` and `@oxlint/plugins`: 1.94.0 → 1.95.0, which `@effect/tsgo` 0.74
    supports
  - `oxlint-tsgolint`: 7.0.2008 → 7.0.2009
  - `knip`: ^6.48.0 → ^6.49.0
  - `nx`: ^24.0.6 → ^24.1.0
  - `vitest`: ^5.1.1 → ^5.1.2
  - `@types/node`: ^26.6.6 → ^26.6.11
  - `@changesets/cli`: ^3.0.3 → ^3.1.0
  - `@changesets/changelog-github`: ^1.0.1 → ^2.0.0
  - `@types/react`: ^19.3.0 → ^19.3.3
  - `vite`: ^8.3.8 → ^8.4.0
  - `@rolldown/plugin-babel`: ^0.3.1 → ^0.3.2
  - `expo-router`: ~58.0.32 → ~58.0.33
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.10

## 0.2.9

### Patch Changes

- [`241a437`](https://github.com/EthanShoeDev/shoemaker/commit/241a437a038f9693089388062e2365b45c75d8d1) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.1.4 → 4.1.5
  - `@effect/tsgo`: 0.70.0 → 0.73.4
  - `oxlint-tsgolint`: 7.0.2007 → 7.0.2008
  - `oxfmt`: 0.79.0 → 0.80.0
  - `knip`: ^6.45.1 → ^6.48.0
  - `@tanstack/eslint-plugin-query`: ^5.108.0 → ^5.108.4
  - `eslint-plugin-testing-library`: ^7.16.2 → ^7.16.3
  - `bun-types`: ^1.4.4 → ^1.4.5
  - `@tanstack/react-start`: ^1.169.5 → ^1.169.7
  - `@tanstack/react-query`: ^5.108.0 → ^5.108.4
  
  Bun moves from 1.4.4 to 1.4.5: `packageManager`, `devEngines`, the flake's
  bun overlay and the CI setup action all follow, and doctor's `bun-version`
  check expects 1.4.5.
  
  Existing repos: `bun run shoemaker:sync`, then re-enter `nix develop` so the
  shell picks up bun 1.4.5, then `bun install`. A version the repo already
  raised past these stays as it is. A Dockerfile on `oven/bun:1.4.4` needs its
  tag moved by hand; doctor reports it.
  
  `@effect/tsgo` 0.73 widens `effecttsgo/missed-pipeable-opportunity` (already
  at `error`) to nested single-argument calls such as
  `Schema.optional(Schema.Array(Schema.String))` and
  `Effect.forkScoped(Effect.forever(Effect.gen(…)))`. In an existing repo, after
  `shoemaker sync` and `bun install`:
  
  1. Run the repo's `lint:check` and list the `missed-pipeable-opportunity`
     errors.
  2. Rewrite each flagged `outer(inner(x))` as `x.pipe(inner, outer)`, innermost
     first, e.g. `Schema.String.pipe(Schema.Array, Schema.optional)` or
     `Effect.gen(…).pipe(Effect.forever, Effect.forkScoped)`. A call with more
     than one argument becomes its curried form:
     `Option.getOrUndefined(Option.map(o, f))` →
     `o.pipe(Option.map(f), Option.getOrUndefined)`.
  3. Rerun `lint:check` and the tests.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.9

## 0.2.8

### Patch Changes

- [`5d185e9`](https://github.com/EthanShoeDev/shoemaker/commit/5d185e90cc425c90f129b01072ad5d337faefd60) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - An Effect API's `dev` script runs under the repo's secrets tool
  (`varlock run -- bun --watch src/bin.ts`, or `secretspec run`), so the API
  can read env vars beyond its defaulted `PORT`. Under varlock its package.json
  sets `varlock.loadPath` to the repo root, where `.env.schema` lives, as a
  TanStack Start app's already does.
  
  Package tsconfigs include `scripts/**/*`, so build scripts there are
  typechecked and get oxlint's type-aware rules.
  
  A TanStack Start app's `vite.config.ts` always configures import protection
  with `behavior: 'error'`, which fails `vite dev` as well as the build instead
  of mocking a denied import in dev. The client deny-list adds
  `@effect/platform-bun/**` and `@effect/platform-node/**`, `alchemy/**` and
  `@alchemy.run/**` when the repo uses alchemy, and every export of a served
  API (`<api>/**`, which was `<api>/handlers` only).
  
  Sync rewrites all three files, so existing repos pick this up with no manual
  steps. A repo whose client code imports one of the newly denied packages
  fails `vite dev` and `vite build` after syncing until that import moves
  behind a `*.server.*` file or server function.

- [`af14cd9`](https://github.com/EthanShoeDev/shoemaker/commit/af14cd92c3ab77cc8dcea6f86b0253bb9547abf8) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - jscpd skips `CHANGELOG.md`. changesets writes it, and in a `fixed` group each
  release a package sits out adds another "No changes in this release." entry,
  until the run is long enough for jscpd to report the file as a clone of
  itself. `shoemaker sync` rewrites `.jscpd.json`.

- [`ae881f6`](https://github.com/EthanShoeDev/shoemaker/commit/ae881f6909cff8b3f5ea2ffa397870f088578206) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Foldkit apps server-render by default. `vite.config.ts` builds
  `src/entry.server.ts` and prerenders the paths it lists (`/` and `/about` in
  the starter). The deployed host renders every other request, and unknown
  routes get a 404. The starter follows foldkit's SSG template: routing, a
  hydrating `src/entry.ts`, `src/route.ts`, and no `index.html`.
  `rendering: 'spa'` keeps the client-only app. `domain: 'example.com'` on a
  Foldkit app sets the prerender origin (`Request.url` during the build) and,
  on Cloudflare, `domain:` on its `Website.Foldkit`. On AWS a server-rendered
  site gets `output: 'server'`. knip takes both entries as entry points. The new
  `foldkit-rendering` doctor check flags a server-rendered app that still has an
  `index.html` or has no server entry. `adopt` infers `rendering: 'spa'` for a
  Foldkit app without `src/entry.server.ts`.
  
  An Effect API takes `runtime: 'worker'` (a Cloudflare Worker alone: no
  `src/bin.ts`, `tsdown.config.ts`, `start` task, `PORT` or
  `@effect/platform-bun`) or `runtime: 'bun'` (a Bun server alone, also what a
  container runs: no `src/worker.ts`, `./worker` export or alchemy
  dependencies). Unset, nothing changes. `'worker'` needs `infra.deploy:
  'cloudflare'` and an API no site serves. `adopt` infers the runtime from which
  of `src/bin.ts` and `src/worker.ts` exists.
  
  A file shoemaker owns and the user deleted is now a conflict instead of
  being re-created silently on every sync. Its reason says to add the path to
  `unmanaged` or restore it with `--force`.
  
  `effect-versions:check` also checks alchemy's packages. Every `@alchemy.run/*`
  package on alchemy's release train must resolve to `alchemy`'s version, and
  every `@alchemy.run/*` or `@distilled.cloud/*` package must resolve to the
  exact version alchemy's packages pin. The check also fails when a root
  catalog pin in any of these families (or `@effect/*`) is behind, and
  `shoemaker check effect-versions --fix` moves those pins. It leaves pins on
  another major and ranges that already admit the version alone.
  
  Existing repos (for a coding agent). Do this before running `sync`:
  
  1. For each `kind: 'foldkit'` app in `shoemaker.config.ts` whose
     `apps/<app>/src/entry.server.ts` does not exist, add `rendering: 'spa'`.
     Without it, sync rewrites that app's `vite.config.ts` into an SSR build
     around a client-only `main.ts`. Leave the option off for an app that
     already has a server entry.
  2. If such an app's `apps/<app>/vite.config.ts` is listed in `unmanaged`
     only because it holds the `ssr: { serverEntry, clientEntry, build }`
     block, remove it from `unmanaged`. Set the app's `domain` if `build.prerender`
     has an `origin`. Run `bunx shoemaker sync --dry-run` and check that the only
     difference left in `vite.config.ts` is formatting.
  3. For each `kind: 'effect-api'` app, set `runtime: 'worker'` if
     `apps/<app>/src/bin.ts` does not exist and `src/worker.ts` does. Set
     `runtime: 'bun'` if the repo deploys to Cloudflare and `src/worker.ts` does
     not exist. Then remove that app's `package.json` and `tsdown.config.ts` from
     `unmanaged` if they are listed only because of the runtime.
  4. Run `bunx shoemaker sync`. A conflict that reads "deleted by user" is an
     owned file you removed: add its path to `unmanaged` to keep it deleted, or
     pass `--force <path>` to restore it.
  5. Run `bun install`, then `bun run effect-versions:check`. If it lists
     catalog pins behind their family, run
     `bunx shoemaker check effect-versions --fix` and `bun install` again.
  6. Run `bunx shoemaker doctor .`, then the repo's lint, typecheck and tests.

- [`54c12db`](https://github.com/EthanShoeDev/shoemaker/commit/54c12dbcf4f2b8402f376be1b15393f8a2ad41d6) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.1.2 → 4.1.4
  - `oxlint`: 1.90.0 → 1.94.0
  - `alchemy`: 2.0.0-beta.85 → 2.0.0-beta.87
  - `expoSdk`: ~58.0.23 → ~58.0.26
  - `@effect/tsgo`: 0.64.1 → 0.70.0
  - `oxlint-tsgolint`: 7.0.2005 → 7.0.2007
  - `oxfmt`: 0.76.0 → 0.79.0
  - `knip`: ^6.44.1 → ^6.45.1
  - `jscpd`: ^5.4.2 → ^5.4.3
  - `@tanstack/eslint-plugin-query`: ^5.105.3 → ^5.108.0
  - `turbo`: ^2.11.10 → ^2.11.13
  - `nx`: ^24.0.3 → ^24.0.6
  - `tsdown`: ^0.23.5 → ^0.23.7
  - `vitest`: ^5.1.0 → ^5.1.1
  - `varlock`: ^1.24.0 → ^1.25.0
  - `@varlock/vite-integration`: ^1.5.5 → ^1.5.6
  - `@varlock/cloudflare-integration`: ^1.6.3 → ^1.6.4
  - `vite`: ^8.3.5 → ^8.3.8
  - `@vitejs/plugin-react`: ^6.2.1 → ^6.3.0
  - `@rolldown/plugin-babel`: ^0.3.0 → ^0.3.1
  - `tailwindcss`: ^4.3.4 → ^4.3.5
  - `@tailwindcss/vite`: ^4.3.4 → ^4.3.5
  - `@tanstack/react-start`: ^1.169.4 → ^1.169.5
  - `@tanstack/router-plugin`: ^1.168.48 → ^1.169.0
  - `@tanstack/react-query`: ^5.105.3 → ^5.108.0
  - `foldkit`: ~0.170.0 → ~0.171.0
  - `@foldkit/vite-plugin`: ~0.29.0 → ~0.29.1
  - `@foldkit/devtools`: ~0.170.0 → ~0.171.0
  - `expo-router`: ~58.0.30 → ~58.0.32
  - `expo-status-bar`: ~58.0.4 → ~58.0.5
  - `expo-constants`: ~58.0.15 → ~58.0.16
  - `expo-linking`: ~58.0.16 → ~58.0.17
  - `uniwind`: ^1.13.1 → ^1.14.0
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
  
  `@effect/tsgo` 0.70 adds `effecttsgo/missing-concurrency-option`, and oxlint
  1.94 reports `promise/prefer-catch`; both land at `error`. In an existing repo,
  after `shoemaker sync` and `bun install`:
  
  1. Run the repo's `lint:check` and list the errors from those two rules.
  2. For each `Effect.forEach` / `Effect.all` without `concurrency`, pass
     `{ concurrency: 1 }` (merged into an existing options object such as
     `{ discard: true }`) to keep it sequential, or the concurrency you intend.
  3. Rewrite each `promise.then(onOk, onErr)` as
     `promise.then(onOk).catch(onErr)`.
  4. Rerun `lint:check` and the tests.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.8

## 0.2.7

### Patch Changes

- [`a226fe2`](https://github.com/EthanShoeDev/shoemaker/commit/a226fe236a753aa3fb6e1d69676515b87b270cdc) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - alchemy and the `@alchemy.run/*` providers move to `2.0.0-beta.85`. In it,
  `AWS.state()` keeps state in a DynamoDB table (`alchemy-state`) instead of the
  S3 bucket, and refuses to deploy a stage that is still in S3 until
  `alchemy state migrate` moves it. `Cloudflare.state()` and
  `Alchemy.localState()` are unchanged. The `init` wizard now says a DynamoDB
  table is created for AWS state.
  
  Existing repos with `state: AWS.state()` (for a coding agent). `sync` moves
  the pin, after which `infra:deploy` stops with "Stage '…' is still in the S3
  state store":
  
  1. Run `bunx shoemaker sync`, then `bun install`, and confirm
     `node_modules/alchemy/package.json` is `2.0.0-beta.85`.
  2. Run `bun run typecheck`. beta.85 also moved GitHub `Ruleset` rules to
     top-level props, `Test.make` into `@alchemy.run/test`, and
     `Cloudflare.state({ name })` to `Cloudflare.state({ workerName })`; fix any
     hand-written code that uses them.
  3. Stop and ask the user before going further: the next step touches the real
     state store. With their permission, they run
     `bunx alchemy state migrate` from the repo root once no deploy is in flight
     (it migrates every stage, copies records to DynamoDB and fences the S3
     copy, never deleting it; rerun it for any stage it reports `blocked`).
     To stay on S3 instead, set `state: AWS.state({ backend: 's3' })` in
     `alchemy.run.ts`.

- [`a9fd328`](https://github.com/EthanShoeDev/shoemaker/commit/a9fd3287655b47dd2f3440d5e5fd0a05ba4efcce) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Repos with the agents feature get a `.mcp.json` of project MCP servers. When
  the alchemy Stack registers the Cloudflare provider, it holds Cloudflare's
  observability server (`https://observability.mcp.cloudflare.com/mcp`), which
  signs in with OAuth, so no credential is committed. Sync merges its servers
  into the file, so servers added by hand stay. `doctor` reports a repo that
  depends on `@alchemy.run/cloudflare` or `wrangler` without that server.
  
  An existing repo picks it up on the next `sync`. If it already has a
  `.mcp.json`, sync reports it as untracked; `bunx shoemaker sync --force
  .mcp.json` merges the server in and keeps the others.

- [`a226fe2`](https://github.com/EthanShoeDev/shoemaker/commit/a226fe236a753aa3fb6e1d69676515b87b270cdc) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `oxfmt`: 0.75.0 → 0.76.0
  - `tsdown`: ^0.23.4 → ^0.23.5
  - `tailwindcss`, `@tailwindcss/vite`: ^4.3.3 → ^4.3.4
  - `expo`: ~58.0.22 → ~58.0.23, with the native module ranges SDK 58.0.23
    pins (`expo-router` ~58.0.30, `expo-constants` ~58.0.15, `expo-linking`
    ~58.0.16, `react-native-safe-area-context` ~5.11.1)
  
  `oxlint` and `@oxlint/plugins` stay at 1.90.0: `@effect/tsgo` 0.64.1 supports
  oxlint up to 1.90.0, and `effect-tsgo patch --oxlint` (the `prepare` script)
  fails `bun install` on 1.91.0. The weekly version update now holds oxlint
  until `@effect/tsgo` lists a newer one.
  
  `flake.nix` escapes `${` in the repo description, which Nix would otherwise
  read as an interpolation, and `secretspec.toml` escapes every control
  character TOML requires (DEL was left raw).
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.7

## 0.2.6

### Patch Changes

- [`f0238e6`](https://github.com/EthanShoeDev/shoemaker/commit/f0238e68353ceaecd1220aad8154b22cd175f899) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - TanStack Start apps get `@babel/core` `^7.29.0` again, not `^8`. With bun's
  hoisted linker the web app's Babel lands at the root, Metro loads it, and
  Expo's Babel 7 presets refuse it, so an Expo app beside a web app could not
  bundle (`Requires Babel "^7.0.0-0", but was loaded with "8.0.10"`).
  `@rolldown/plugin-babel` and the React Compiler work with either. The weekly
  version update holds `@babel/core` there, and the e2e test now bundles every
  Expo app with `expo export`.
  
  Existing repos (for a coding agent). `sync` keeps a dependency version a repo
  raised, so it leaves `^8` in place:
  
  1. In the root `package.json` `workspaces.catalog`, set `@babel/core` to
     `^7.29.0`.
  2. Run `bun install` and confirm `node_modules/@babel/core/package.json` is
     7.x.
  3. If the repo has an Expo app, run
     `bunx expo export --platform android --output-dir /tmp/expo-bundle` in it;
     it must bundle without a Babel version error.

- [`f0238e6`](https://github.com/EthanShoeDev/shoemaker/commit/f0238e68353ceaecd1220aad8154b22cd175f899) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.1.1 → 4.1.2
  - `@effect/tsgo`: 0.63.0 → 0.64.1
  - `@tanstack/eslint-plugin-query`: ^5.105.1 → ^5.105.3
  - `eslint-plugin-playwright`: ^2.12.1 → ^2.12.2
  - `vitest`: ^5.0.5 → ^5.1.0
  - `@vitejs/plugin-react`: ^6.1.2 → ^6.2.1
  - `@tanstack/react-query`: ^5.105.1 → ^5.105.3
  
  `@effect/tsgo` 0.64 adds `yield-in-call-argument` and stops reporting
  `strict-effect-provide` at an entry point, so the library seed test now yields
  into a const and the Effect CLI seed `bin.ts` drops its disable directive.
  
  Existing repos (for a coding agent). Those seeds are not rewritten by `sync`:
  
  1. Run `bun run shoemaker:sync`, then `bun install`. A version the repo
     already raised past these stays as it is.
  2. Run the repo's lint check. For each `effecttsgo(yield-in-call-argument)`
     error, move the `yield*` into a `const` on the line before and pass the
     const instead, e.g. `const greeting = yield* greeter.greet('Ada');`.
  3. For each "Unused oxlint-disable directive" error on an
     `effecttsgo/strict-effect-provide` line (usually `apps/<cli>/src/bin.ts`),
     delete that comment line.
  4. Run the lint check and tests again; both must pass.

- [`f0238e6`](https://github.com/EthanShoeDev/shoemaker/commit/f0238e68353ceaecd1220aad8154b22cd175f899) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `sync` writes a generated file the repo's formatter ignores exactly as
  rendered. It used to format `apps/<app>/uniwind-types.d.ts` anyway, so the seed
  was not the bytes Uniwind writes and the first Metro bundle changed it. The
  seed only lands in new repos; in an existing one, the next bundle rewrites the
  file once, and that change can be committed.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.6

## 0.2.5

### Patch Changes

- [`c1baaaf`](https://github.com/EthanShoeDev/shoemaker/commit/c1baaaf7a7753bd0dc4bfa5163176fb3fcdab883) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The formatter and jscpd skip drizzle-kit's migration snapshots
  (`**/migrations/*/snapshot.json`). They are generated, and each repeats most of
  the one before, so a repo's second migration failed `jscpd:check`.

- [`c1baaaf`](https://github.com/EthanShoeDev/shoemaker/commit/c1baaaf7a7753bd0dc4bfa5163176fb3fcdab883) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `.env.schema` leaves a project-owned spot for varlock plugins. The managed
  `header` region now ends before the `# ---` divider, and the lines between it
  and the divider belong to the project, so root decorators such as
  `@plugin(@varlock/infisical-plugin)` and `@initInfisical(...)` survive `sync`.
  varlock reads every comment block before the first item as header, so they
  take effect there. shoemaker has no plugin option: plugin arguments such as a
  self-hosted Infisical URL can be private, so each repo writes its own and can
  pass them as `$VAR` references that resolve from `.env.local` or CI.
  
  In an existing repo, after `shoemaker sync`:
  
  1. In `.env.schema`, find `# shoemaker:end header`. `sync` removed the `# ---`
     divider that used to sit just above it.
  2. Directly below that marker, with no blank line, add
     `# Project root decorators (plugins) go here; shoemaker never touches them.`
     and then `# ---`, then keep the blank line before `# shoemaker:begin vars`.
  3. Put any plugin decorators between those two new lines. In a public repo,
     don't commit a private value such as a self-hosted URL: pass
     `siteUrl=$INFISICAL_SITE_URL`, and declare that variable (and the plugin's
     credentials) as `@sensitive` in the project-only section at the bottom.
- Updated dependencies [[`c1baaaf`](https://github.com/EthanShoeDev/shoemaker/commit/c1baaaf7a7753bd0dc4bfa5163176fb3fcdab883)]:
  - shoemaker-oxfmt-config@0.2.5

## 0.2.4

### Patch Changes

- [`391ac9d`](https://github.com/EthanShoeDev/shoemaker/commit/391ac9d1cb7005adeef430b0f4d87ea909531cd3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - An Expo app can opt into Android releases that
  [Obtainium](https://obtainium.imranr.dev) installs and updates from:
  `{ name: 'mobile', kind: 'expo', androidRelease: { package: 'dev.example.mobile' } }`.
  It needs `features.changesets` and `ci: 'github'`. Merging the "chore: version
  packages" PR then tags the app (`changeset git-tag`), and
  `.github/workflows/release.yml` builds a signed APK with Gradle and publishes
  it as that tag's GitHub Release.
  
  Every repo with an Expo app gets an `android` nix dev shell
  (`nix develop .#android`): the default shell plus the Android SDK, NDK, CMake
  and JDK 17 from [android-nixpkgs](https://github.com/tadfisher/android-nixpkgs),
  pinned in `nix/android.nix` (owned) to what the Expo SDK's React Native builds
  with. The flake gains the `android-nixpkgs` input, its binary cache and
  `allowUnfree` (the SDK is unfree). Gradle uses the SDK's `aapt2` and downloads
  no SDK packages, so builds work on NixOS. The new `android-dev-shell` doctor
  check flags a flake that does not expose it.
  
  - `apps/<app>/android-release.ts` (owned) exports `withAndroidRelease`. It
    sets `version` and `android.versionCode` (1.2.3 is 1002003) from
    `package.json` and `android.package` from the config. Its config plugin
    signs release builds with an upload key read from
    `<APP>_ANDROID_KEYSTORE_BASE64`, `<APP>_ANDROID_KEYSTORE_PASSWORD` and
    `<APP>_ANDROID_KEY_ALIAS`, and a release build fails if the key is
    missing.
  - Those variables are declared in `.env.schema` / `secretspec.toml`. The
    workflow reads them from GitHub Actions secrets. The root `apk:<app>`
    script loads them through the secrets manager and builds the same APK
    locally (`build:apk` in the app). The script and the workflow both build in
    the `android` dev shell.
  - The new `android-release` doctor check flags an opted-in app whose
    `app.config.ts` does not use `withAndroidRelease`, or a changesets config
    that does not tag private packages.
  
  `sync` also treats a package's own `version` as a floor, like dependency
  versions: it no longer resets a version changesets bumped back to `0.0.0`, and
  the bump no longer makes package.json look hand-edited.
  
  Every Expo app's `ios` / `android` scripts are now `expo start -i` /
  `expo start -a`. They do the same thing, but `expo prebuild` rewrites the
  long forms to `expo run:*`, which made package.json look hand-edited.
  
  Existing repos with an Expo app (for a coding agent). `sync` writes
  `nix/android.nix` but leaves the flake outside its regions alone:
  
  1. In `flake.nix`, replace `inputs.nixpkgs.url = ...;` with an `inputs` set
     holding the same `nixpkgs.url` plus
     `android-nixpkgs = { url = "github:tadfisher/android-nixpkgs"; inputs.nixpkgs.follows = "nixpkgs"; };`.
     Add
     `nixConfig = { extra-substituters = ["https://android-nixpkgs.cachix.org"]; extra-trusted-public-keys = ["android-nixpkgs.cachix.org-1:2lZoPmwoyTVGaNDHqa6A32tdn8Gc0aMWBRrfXN1H3dQ="]; };`.
  2. Add `android-nixpkgs` to the `outputs` arguments. Where `forAllSystems`
     imports nixpkgs, use
     `overlays = [bunOverlay android-nixpkgs.overlays.default];` and add
     `config.allowUnfree = true;`.
  3. Make the `devShells` set `rec` and add
     `android = import ./nix/android.nix {inherit pkgs default;};` after
     `default`.
  4. Run `nix flake lock`, `nix fmt`, and `nix develop .#android --command true`,
     then commit `flake.lock`. `bunx shoemaker doctor .` runs the
     `android-dev-shell` check.
  
  Then, for the app that should ship Android releases (`mobile` stands for the
  app, `MOBILE` for its name in SCREAMING_SNAKE_CASE, `@scope` for the repo's
  scope):
  
  1. Make sure `features.changesets` is `true` and `ci` is `'github'` in
     `shoemaker.config.ts`, add
     `androidRelease: { package: '<application id>' }` to the app's entry, and
     run `bun run shoemaker:sync`. The application id can never change once
     people install the app. If the app already ships to Play, use its
     existing id.
  2. In `apps/mobile/app.config.ts`, add
     `import { withAndroidRelease } from './android-release.ts';`, delete
     `version` (and any `android.package` / `android.versionCode`), and change
     the default export to `export default withAndroidRelease(config);`.
  3. In `.changeset/config.json`, add
     `"privatePackages": { "version": true, "tag": true }`.
  4. If `apps/mobile/android/` is committed (not prebuilt), stop:
     `build:apk` runs `expo prebuild --clean`, which regenerates it. Ask the
     user before going further.
  5. Ask the user for the upload keystore, or have them create one with the
     `keytool` command in the app README's "Android releases" section. Have them
     store the three `MOBILE_ANDROID_*` values as GitHub Actions secrets and in
     the secrets manager. Never commit the keystore.
  6. Run `bun run shoemaker:sync`, then `bunx shoemaker doctor .` (the
     `android-release` check must pass), `bun install`, and the repo's
     `lint:check`, `typecheck` and `test`.

- [`391ac9d`](https://github.com/EthanShoeDev/shoemaker/commit/391ac9d1cb7005adeef430b0f4d87ea909531cd3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `doctor`, `adopt` and `check` skip gitignored files. In a git repo they only
  read what `git ls-files --cached --others --exclude-standard` lists, so cloned
  reference repos (`docs/cloned-repos-as-docs/`, `.external/`) and build output
  no longer produce findings. Outside git they read every file except
  `node_modules`, `.git`, `dist`, `.turbo`, `.external` and `.direnv`, as before.
  Globs go through Effect's `FileSystem.glob`, which skips those directories
  without reading them, in place of `Bun.Glob`, which walked all of
  `node_modules` and filtered afterwards.
  
  `doctor` and `adopt` now work on Windows. `Bun.Glob` returned
  backslash-separated paths there, so every package's folder came out empty,
  `adopt` found no apps or packages, and the doctor printed backslash paths.
  `FileSystem.glob` and git both return `/`-separated paths, and the repo's name
  comes from `Path.basename` instead of splitting the root on `/`.
  
  The `turbo-fix-uncached` check no longer flags a fix task that a package opts
  out of with `"command": null`, since it runs nothing.

- [`c1546c7`](https://github.com/EthanShoeDev/shoemaker/commit/c1546c7e82d04d561a1fce4d5411b01b0f5a007a) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Expo apps style with [Uniwind](https://uniwind.dev): Tailwind `className`s on
  React Native components, compiled by Metro. `metro.config.ts` (owned) wraps
  the config in `withUniwindConfig`. The app gains `uniwind` and `tailwindcss`,
  a seeded `global.css` that the layout imports, and a seeded
  `uniwind-types.d.ts`. The seed holds the exact bytes Uniwind writes, so
  `className` typechecks before Metro has run, and lint and format skip the
  file. The app's tsconfig adds `expo/types`, which declares CSS imports. Expo
  otherwise reaches that only through the gitignored `expo-env.d.ts`. The
  starter screen uses classes instead of `StyleSheet`.
  
  A repo with more than one UI app (TanStack Start, Foldkit or Expo) gets
  `packages/theme`, a CSS-only package:
  
  - `tokens.css` (seed) declares each color in `@theme` and sets it under
    `@variant light` and `@variant dark`, with shadcn/ui's names and neutral
    values, plus the radii.
  - `web.css` (owned) imports the tokens and defines the `light` and `dark`
    variants the way Uniwind does on native.
  - Web apps import `@<scope>/theme/web.css` and Expo apps import
    `@<scope>/theme/tokens.css`, so `bg-background` is one color everywhere. A
    `.light` or `.dark` class picks the theme; otherwise the system setting
    does.
  - The package opts out of `typecheck`, `test` and `oxlint`. A package task
    can now set `command: null`, rendered as `"command": null` in its
    `turbo.jsonc`; under nx the package gets no script or target.
  - `theme` is a reserved name in such a repo.
  
  Two new doctor checks:
  
  - `theme-tokens` flags a stylesheet whose theme variants do not all set the
    same variables, which Uniwind reports at bundle time. In
    `packages/theme/tokens.css` it also flags a themed color missing from
    `@theme` (so it has no web utility) and directives Uniwind cannot parse
    (`@plugin`, `@source`, `@custom-variant`, `@config`, `source()`).
  - `theme-imports` flags a Tailwind or Uniwind app that does not depend on and
    import the theme package.
  
  Existing repos (for a coding agent). `sync` writes the new files, but never
  edits the seeds that already exist:
  
  1. In each Expo app's `app/_layout.tsx`, add `import '../global.css';` as the
     first import. If the app already styled with Uniwind or NativeWind from
     another stylesheet, merge that stylesheet into `global.css` and delete it.
  2. With more than one UI app, add `@import '@<scope>/theme/web.css';` after
     `@import 'tailwindcss';` in each web app's `src/styles.css`. Move any
     colors the apps already share into `packages/theme/tokens.css` under the
     same names in both variants, and delete them from the apps.
  3. Run `shoemaker doctor` and fix any `theme-tokens` or `theme-imports`
     findings.

- [`391ac9d`](https://github.com/EthanShoeDev/shoemaker/commit/391ac9d1cb7005adeef430b0f4d87ea909531cd3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `sync` no longer shortens a list in a file it merges into (`package.json`)
  when it has no baseline for that file, as in a repo being adopted. Every entry
  in such a file is the user's, so instead of replacing the list it reports a
  conflict naming the entries it would drop (`/workspaces: "tools/*"`), and
  `--force` does not override that: remove them by hand first. Adding entries,
  and shortening a list shoemaker wrote itself, work as before. Files shoemaker
  owns whole (`turbo.jsonc`, tsconfigs, `vitest.config.ts`) are still replaced
  by `--force`.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.4

## 0.2.3

### Patch Changes

- [`083eb38`](https://github.com/EthanShoeDev/shoemaker/commit/083eb387a8a13da569c0f25020d32f81b5be1446) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New package kind `frontend` (`{ name: 'frontend', kind: 'frontend', api: 'api' }`):
  client code the repo's frontends share, with no React and no UI. It holds the
  effect-api app's endpoints as Effect atoms: `ApiClient` (`AtomHttpApi` over the
  contract), `withApiTransport` to seed an atom registry with where requests go,
  and one atom module per resource. `init` adds one when a TanStack Start site
  serves an API (`--no-frontend` to skip).
  
  A site that serves an API with a frontend package reads it through those atoms
  instead of `callApi`: the router owns a raf-effect-atom registry (one per
  server request, one per tab), route loaders start atoms with
  `context.atoms.ensure`, components read them with `useAtomResult`, and the
  server's results stream into the browser's registry. Every TanStack Start
  app's `tsconfig.json` now sets `declaration: false`, since an app emits no
  declarations and raf-effect-atom's router context otherwise fails TS2883.
  
  Existing repos with a site serving an API that want this (for a coding agent;
  `web` stands for the site, `api` for the effect-api app, `@scope` for the
  repo's scope):
  
  1. Add `{ name: 'frontend', kind: 'frontend', api: 'api' }` to `packages` in
     `shoemaker.config.ts`, then run `bun run shoemaker:sync`. It writes
     `packages/frontend/` and updates `apps/web/package.json`
     (`@scope/frontend`, `@effect/atom-react` and `raf-effect-atom` in;
     `@scope/api-contract` out) and `apps/web/tsconfig.json`.
  2. Generate a scratch repo with the same config
     (`bunx shoemaker init /tmp/frontend-ref --yes --no-git --apps tanstack-start,effect-api`)
     and copy its `apps/web/src/api-transport.ts` and
     `apps/web/test/api-transport.test.ts` into the repo, fixing the scope.
  3. Merge the scratch repo's `apps/web/src/router.tsx` (`makeRegistry`,
     `Loader.make`, `setupRouterAtoms`) and `apps/web/src/routes/__root.tsx`
     (`createRootRouteWithContext`, `WaterfallDetection`) into the repo's.
  4. For each `callApi(...)` in a loader, add a query atom to
     `packages/frontend/src/<resource>.ts` (`ApiClient.query` with a
     `serializationKey`), return `context.atoms.ensure(atom, ...args)` from the
     loader, and read it in the component with
     `useAtomResult(atom, Route.useLoaderData())`. Writes become
     `ApiClient.mutation` atoms that pass `reactivityKeys`.
  5. Delete `apps/web/src/api-client.ts` and its test once nothing imports
     `callApi`.
  6. `bun install`, then `bunx turbo run lint:check typecheck test build`.

- [`1c07e69`](https://github.com/EthanShoeDev/shoemaker/commit/1c07e69e919797bd8e9431cfd55aad2f5a3622ff) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.1.0 → 4.1.1
  - `expoSdk`: ~58.0.21 → ~58.0.22
  - `knip`: ^6.43.0 → ^6.44.1
  - `@tanstack/eslint-plugin-query`: ^5.105.0 → ^5.105.1
  - `nx`: ^24.0.2 → ^24.0.3
  - `tsdown`: ^0.23.3 → ^0.23.4
  - `varlock`: ^1.23.0 → ^1.24.0
  - `@varlock/vite-integration`: ^1.5.4 → ^1.5.5
  - `@varlock/cloudflare-integration`: ^1.6.2 → ^1.6.3
  - `@rolldown/plugin-babel`: ^0.2.4 → ^0.3.0
  - `@babel/core`: ^7.29.0 → ^8.0.10
  - `@tanstack/react-query`: ^5.105.0 → ^5.105.1
  - `foldkit`: ~0.169.0 → ~0.170.0
  - `@foldkit/vite-plugin`: ~0.28.0 → ~0.29.0
  - `@foldkit/devtools`: ~0.169.0 → ~0.170.0
  - `expo-router`: ~58.0.28 → ~58.0.29
  - `react-native-screens`: ~4.30.0 → ~4.30.1
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.3

## 0.2.2

### Patch Changes

- [`52a67c8`](https://github.com/EthanShoeDev/shoemaker/commit/52a67c86f3a08ed1929e75dbedc0078a272fc459) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos now get `^<this CLI's version>` for shoemaker and the
  `shoemaker-*` config packages. It used to be a hard-coded `^0.1.0`, which on
  0.x never matches 0.2.x, so synced repos installed 0.1.x tooling, and a repo
  that raised the catalog by hand got a root `package.json` conflict on every
  sync. A test now fails if the range stops admitting the released versions,
  and a new `doctor` check, `shoemaker-versions`, reports any shoemaker-* range
  that excludes the running CLI.
  
  Existing repos (for a coding agent):
  
  1. Run `bun run shoemaker:sync`. It writes `^<version>` for every
     shoemaker-* entry in the root catalog. A repo that held the catalog at
     `^0.2.x` by hand no longer sees the root `package.json` conflict.
  2. `bun install`, then run the repo's checks.

- [`f995013`](https://github.com/EthanShoeDev/shoemaker/commit/f995013a8b5da179c52abcd8e7e3e1831e132cd0) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `sync` treats dependency versions in package.json files as a floor. A repo
  that raises a version past what shoemaker writes keeps it, and that bump no
  longer makes the file look hand-edited, so it is not a conflict. A newer
  version from shoemaker still replaces an older one. Changing a version into
  another kind of spec (`catalog:`, `file:`, a range) is still a hand edit.
  
  Existing repos need nothing: locks written by older versions are still
  recognized.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.2

## 0.2.1

### Patch Changes

- [`d0cbf79`](https://github.com/EthanShoeDev/shoemaker/commit/d0cbf79e6802140a5634403e48d0350244293fe5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - An effect-api app's HttpApi now lives in its own package,
  `packages/<api>-contract` (`@scope/<api>-contract`), with a test that the
  contract documents every endpoint. The API implements it, and clients (the
  site that serves it, a future mobile app) depend on the contract rather than
  the server. The API app no longer exports `./api`. `adopt` reads an existing
  `packages/<api>-contract` as part of the API, and an app or package can't take
  that name. `shoemaker check package-boundaries` now allows one app dependency:
  a TanStack Start site with an `src/routes/api.$.ts` route may depend on the
  API it mounts there.
  
  Existing repos (for a coding agent; `api` stands for the effect-api app's
  name, `@scope` for the repo's scope):
  
  1. Run `bun run shoemaker:sync`. It writes `packages/api-contract/`
     (`package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`,
     `test/index.test.ts`, `README.md`) and adds `@scope/api-contract` to
     `apps/api/package.json` (and to the serving site's, if any).
  2. Replace the seeded `packages/api-contract/src/index.ts` with the body of
     `apps/api/src/api.ts`, keeping any `.prefix('/api')`, then delete
     `apps/api/src/api.ts`. Update `packages/api-contract/test/index.test.ts`
     to list the API's real paths.
  3. Change every `from './api.ts'`, `from '../src/api.ts'` and
     `from '@scope/api/api'` import to `from '@scope/api-contract'`.
  4. Remove the `./api` export from `apps/api/package.json`.
  5. `bun install`, then `bunx turbo run lint:check typecheck test build`.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.2.1

## 0.2.0

### Minor Changes

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `init` no longer runs `bun install` (the `--install` flag is gone); the next
  steps say to run it. Alchemy Stacks can register providers apart from where
  apps deploy, including GitHub (repos, Actions secrets and variables) or none
  at all: the wizard asks which providers to use, `--alchemy-providers` adds
  them from the command line, and `infra.providers` records them in
  `shoemaker.config.ts`.

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `init` commits the generated files as "init via shoemaker", so the first
  commit shows exactly what shoemaker wrote. `--no-git` still skips git
  entirely; without a git identity the files are left staged.

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A TanStack Start app can serve an effect-api app at `/api`
  (`{ kind: 'tanstack-start', api: '<api app>' }` in `shoemaker.config.ts`).
  `init` does this by default when both are chosen; `--no-serve-api` keeps them
  apart. The site mounts the API's handlers on an `/api/$` server route and
  calls it through one typed client, `callApi`. While the server renders, the
  client reaches the API in-process; in the browser it uses same-origin
  `fetch`. `createIsomorphicFn` chooses between the two. Import protection
  blocks the API's handlers from the browser bundle, and the site deploys the
  API, so it gets no Worker of its own.
  
  Existing repos (for a coding agent; `web` and `api` stand for the app names):
  
  1. Add `api: 'api'` to the `web` app in `shoemaker.config.ts`, then run
     `bun run shoemaker:sync`. That writes `apps/web/src/api.server.ts`,
     `src/api-client.ts`, `src/routes/api.$.ts` and `test/api-client.test.ts`,
     and updates both apps' `package.json` and `apps/web/vite.config.ts`.
  2. In `apps/api/src/api.ts`, append `.prefix('/api')` to the `HttpApi`
     chain.
  3. If the repo deploys to Cloudflare: in `alchemy.run.ts`, remove the
     `./apps/api/src/worker.ts` import and the API's `yield*` and output.
     Delete `apps/api/src/worker.ts`, the `./worker` export, and the
     `@alchemy.run/cloudflare` and `alchemy` dependencies in
     `apps/api/package.json`.
  4. Optionally load data through the API in `apps/web/src/routes/index.tsx`:
     `loader: ({ abortController }) => callApi((api) => ..., { signal: abortController.signal })`.
  5. `bun install`, then `bunx turbo run lint:check typecheck test build`. The
     build regenerates `src/routeTree.gen.ts` with the `/api/$` route.

### Patch Changes

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Ignore `.external/` (reference repos cloned for agents to read) instead of
  `docs/cloned-repos-as-docs/`: generated repos gitignore it, and the shared
  oxlint, oxfmt and knip configs, jscpd and VS Code skip it.

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New repos get a `flake.lock` pinned to a known nixpkgs revision, so the first
  `nix fmt` (run by `lint:check`) or `nix develop` no longer writes one and
  leaves the fresh repo with an uncommitted file. `bun run update:nix-flake`
  moves it forward. Existing repos already have the lock nix wrote: commit it.
- Updated dependencies [[`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da)]:
  - shoemaker-oxfmt-config@0.2.0

## 0.1.1

### Patch Changes

- [`ecdfb45`](https://github.com/EthanShoeDev/shoemaker/commit/ecdfb451f77bc5cfc5ba05d106561c7aea157aa1) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Move to Effect 4.1.0, and pin `@effect/platform-node-shared` alongside it so
  `bunx shoemaker` no longer crashes with "Cannot find module
  'effect/crypto/Aead'" when `@effect/platform-bun`'s `^` range resolves past
  the pinned `effect`. Generated repos now get Effect 4.1.0; foldkit apps will
  not build until foldkit supports it.
- Updated dependencies []:
  - shoemaker-oxfmt-config@0.1.1
