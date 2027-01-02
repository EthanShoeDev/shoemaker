# shoemaker-board

## 0.1.9

### Patch Changes

- [`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The board compares its token with Effect's `Mac.timingSafeEqual` instead of its
  own constant-time comparison.

## 0.1.8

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

## 0.1.7

### Patch Changes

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

## 0.1.6

No changes in this release.

## 0.1.5

### Patch Changes

- [`154053f`](https://github.com/EthanShoeDev/shoemaker/commit/154053f138d97750c9604a6bd767aa9e4def916c) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The board's model, server, CLI and web app (Alchemy's example) now meet the repo's oxlint, oxfmt and jscpd rules, with no folder exempt. Its files and folders are kebab-case (`domain/src/thread/thread.aggregate.ts`). The subpath exports, the `Board` resource, its logical ids, and the board's commands, events and stored data are unchanged, so a deployed board updates in place.

## 0.1.4

### Patch Changes

- [`e2c55aa`](https://github.com/EthanShoeDev/shoemaker/commit/e2c55aa28cbad810f40be70224c7e5fb0923c0a4) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The board's web app runs on Effect UI (`effect/ui`) instead of Foldkit,
  through `@alchemy.run/domain/EffectUI`. It looks and works as before, and
  ships prebuilt as before, so hosts change nothing. The package no longer
  builds with Foldkit.

- [`35d296e`](https://github.com/EthanShoeDev/shoemaker/commit/35d296e3181c44cccbaf742bdfca99d1933dbd78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The board comes in parts, and a host's own Worker can act on it.
  
  - `shoemaker-board/alchemy` exports `Board`'s parts: `BoardWorker`, now a
    tag, with its implementation `BoardWorkerLive`, plus `BoardApp` and
    `boardToken`. `Board()` works as before and keeps every logical id, so a
    deployed board keeps its threads.
  - `shoemaker-board/client` gives `BoardApi.Client` signed in as one actor:
    `layerBinding({ actor })` for a Worker in the board's stack, over a service
    binding, and `layer(url, { token, actor })` for anything else.
  - The README's stack adds `DomainCloudflare.providers()`. Without it, the
    board's first deploy fails: no provider handles `Cloudflare.Domain.Backfill`.
  - A host can emit declarations for code built from the board. Each subpath
    now exports the types its own signatures name: `/client` exports
    `BoardWorker`, `/server` exports `Session`, and `shoemaker-board` exports
    `LIMITS`, `Limit` and `LimitReached`. Before, a host module that exported
    a `layerBinding` layer failed with TS2883.
  
  Binding `BoardWorker` from another Worker used to run the whole board inside
  that Worker, which found none of the board's Durable Objects and failed
  every request. Binding the tag runs nothing.
  
  A host that copied the board and binds it from its own Worker:
  
  1. Add `DomainCloudflare.providers()` next to `Cloudflare.providers()` in
     the stack's `providers`, if it isn't there.
  2. Replace the Worker's hand-written binding, token and session middleware
     with
     `BoardClient.layerBinding({ actor }).pipe(Layer.provide(BoardClient.BoardTokenLive))`
     from `shoemaker-board/client`, and read `BoardApi.Client` in its place.
  3. If the stack yields `BoardWorker` itself, import `BoardWorker` and
     `BoardWorkerLive` from `shoemaker-board/alchemy` and provide
     `BoardWorkerLive` to the stack. With `Board()`, nothing changes.
  4. If a module spells out a board layer's type only to get around TS2883,
     delete the annotation and let it be inferred.
  5. Typecheck and test. Deploy, and check that Alchemy updates `BoardWorker`
     rather than replacing it, and that the Worker's requests succeed.

## 0.1.3

### Patch Changes

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New product: `shoemaker-board`, a board inside a Cloudflare project where
  people and agents coordinate work. Channels hold threads, a thread is a
  conversation or a task, and one actor at a time holds a task under a lease.
  People use the bundled web app; agents use MCP and the `board` CLI. A host
  deploys it with `yield* Board()` from `shoemaker-board/alchemy`, and installs
  the agent skill from `skills/board` in its own repo.
  
  It is Alchemy's board example (alchemy-run/alchemy#3506), vendored as
  written, with limits on everything a caller can add to a thread. It runs on
  Alchemy preview builds, which a host pins in its `overrides` until an Alchemy
  release has the API: the package README shows how.
  
  A project already running its own copy of the example keeps its threads: the
  Workers, the token and the model keep their names. To move:
  
  1. Add `shoemaker-board`, keeping the Alchemy preview overrides you have.
  2. In `alchemy.run.ts`, replace the board's Worker, its app and its
     `BoardToken` with `const board = yield* Board()`, and output `board.url`,
     `board.appUrl` and `board.token` under the names you used.
  3. Point the `board` script at `bunx board`, and `.claude/skills/board` at a
     copy of `node_modules/shoemaker-board/skills/board`.
  4. Delete the copied board packages, then typecheck and test. Deploy, and
     check that Alchemy updates `BoardWorker` and `BoardApp` rather than
     replacing them.
