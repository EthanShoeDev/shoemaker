# shoemaker-oxlint-config

## 0.2.21

### Patch Changes

- [`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The lint message for JSONC parsers recommends Effect's `Jsonc.parse` with
  `allowTrailingComma`, and `Json5.parse` only for JSON5.
- Updated dependencies [[`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78)]:
  - shoemaker-oxlint-plugins@0.2.21

## 0.2.20

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.20

## 0.2.19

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

- [`f798f29`](https://github.com/EthanShoeDev/shoemaker/commit/f798f29785673319f426308b5096a30e3eed65d8) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - An Effect log now names its event, lowercase and dotted
  (`area.what_happened`), and carries its values as fields. A query then finds
  every occurrence by its name and reads the values without parsing a sentence.
  This is the log style of Kit Langton's Effect skill.
  
  The new rule, `effect-logs/log-event-name`, is on at `error`. The first
  argument of `Effect.log`, `logInfo`, `logWarning`, `logError`, `logDebug`,
  `logTrace`, `logFatal` (and the message of `logWithLevel`) must be a string
  literal such as `'auth.account_create_failed'`. Values go in
  `Effect.annotateLogs({ … })`, and a cause is the second argument. Sentences,
  templates, variables and a log function passed as a value
  (`Effect.tapError(Effect.logError)`) are reported. Tests, tooling and
  vendored code are exempt. Output meant for a person, such as a script's
  report, goes through `Console` instead of a log.
  
  Log text changes. Anything that matches on the old text (alerts, saved
  queries, tests) needs the new names:
  
  - **shoemaker-admin:**
    - `admin.account_create_failed`
    - `admin.impersonation_start_failed`
    - `admin.impersonation_stop_unaudited`
    - `admin.password_link_unsent`
    - `admin.account_store_failed` (`action`)
    - `admin.migrations_applied` (`product`, `migrations`)
    - `admin.invite_link_unsent`
    - `admin.audit_read_failed`
    - `admin.action_unaudited`, which was "An admin action happened without an audit entry"
    - `admin.action_outcome_unknown`, which was "An admin action failed, its outcome is unknown"
  - **shoemaker-edgehog:**
    - `flags.definitions_load_failed` (`projectId`)
    - `flags.store_unavailable`
  - **shoemaker-alchemy:**
    - `shell.secrets_loaded` (`stage`, `count`)
    - `shell.secrets_overridden` (`stage`, `count`, `keys`)
    - `shell.secret_keys_loaded`
    - `shell.secret_keys_unlisted`
    - `shell.secrets_passed`
    - `shell.secret_written` (`name`, `target`)
    - `stack_secrets.stage_loading`
  
    The shell's stderr lines now end in the event's fields, for example
    `[alchemy-shell] info: shell.secrets_loaded stage=prod count=3`.
  - **shoemaker-utils:** `command.started` (`command`, `cwd`).
  - **shoemaker-spanoptic:** the logs panel shows a log's annotations after its
    message as `key=value`. The demo program logs events.
  
  For an existing repo, a coding agent can follow these steps after updating
  shoemaker:
  
  1. Run `bun run lint:check` and list every `effect-logs(log-event-name)`
     report.
  2. For each one, name the event `<area>.<what_happened>`, in lowercase with
     underscores. The area is the module or feature (`billing`, `auth`), and
     the second part says what happened, in the past tense for a fact
     (`invoice_sent`) or as a state for a failure (`store_unavailable`).
  3. Move every value the message interpolated into
     `.pipe(Effect.annotateLogs({ … }))`, one field per value. Keep a `Cause`
     or error as the second argument of the log call.
  4. Where a helper took the message as a parameter, have it return
     `Effect.annotateLogs({ … })` instead, and write the literal at each call:
     `Effect.logError('area.event', cause).pipe(fields(entry))`.
  5. Where a log is the program's output for a person (a script's report, a
     CLI's result), use `Console.log` instead.
  6. Update tests, alerts and saved queries that match on the old log text.
  7. Run `bun run lint:check` and `bun run test` until both pass.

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
- Updated dependencies [[`a962450`](https://github.com/EthanShoeDev/shoemaker/commit/a9624502bef4e5ffa9644e4af09dd140d88d0389), [`9a26a7e`](https://github.com/EthanShoeDev/shoemaker/commit/9a26a7e93272ccccf7ed1daef0f28a8771e7867a), [`a962450`](https://github.com/EthanShoeDev/shoemaker/commit/a9624502bef4e5ffa9644e4af09dd140d88d0389), [`f798f29`](https://github.com/EthanShoeDev/shoemaker/commit/f798f29785673319f426308b5096a30e3eed65d8), [`c265de8`](https://github.com/EthanShoeDev/shoemaker/commit/c265de84f72fd03c812a4a90d39ee3adeb18c398)]:
  - shoemaker-oxlint-plugins@0.2.19

## 0.2.18

### Patch Changes

- [`d47da6b`](https://github.com/EthanShoeDev/shoemaker/commit/d47da6bda428629367917c51dbf02574328de748) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Turn off `effecttsgo/missing-layer-context`. Since `@effect/tsgo` 0.78.0 it
  sometimes reports a false "Missing 'unknown' in the expected Layer context",
  depending on which checker lints the file. The rule only rewords TypeScript
  errors, so a real missing layer requirement still fails the type check.

- [`8ddd4a8`](https://github.com/EthanShoeDev/shoemaker/commit/8ddd4a8f0e247f56b03092c586b6a44aa974c123) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `@effect/tsgo` 0.78.0 brings a new rule, `effecttsgo/no-static-layer-on-service`,
  that reports a layer kept as a static member of a service class
  (`static readonly layer = ...`): bundlers cannot tree-shake it, so it ships
  wherever the service is imported. It is an error, like the rest of its preset.
  The same release stops reporting assignments to `process.env` under
  `effecttsgo/process-env-in-effect`. A new library package's starter service
  now exports its layer as `<Service>Live`.
  
  Existing repos, in order:
  
  1. Bump the shoemaker packages to this release, run `bun install`, then
     `bun run shoemaker:sync`.
  2. For each layer `bun run lint:check` reports, move it out of the class to a
     module-level export next to it: `static readonly layer = Layer.x(Foo, ...)`
     becomes `export const FooLive = Layer.x(Foo, ...)` after the class, and
     `static readonly layer = this.toLayer(...)` becomes
     `export const FooLive = Foo.toLayer(...)`. A layer that takes options
     becomes a function, `export const fooLayer = (options) => ...`. Rewrite
     every `Foo.layer` to the new name and import it where it is used.
  3. Delete each `oxlint-disable` comment for `effecttsgo/process-env-in-effect`
     that is now reported as an unused directive. Where a comment names other
     rules too, remove only this one.
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.18

## 0.2.17

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.17

## 0.2.16

### Patch Changes

- [`b8aae2b`](https://github.com/EthanShoeDev/shoemaker/commit/b8aae2bc0de070261a591edc83ef9bec4d2cadc3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `effecttsgo/experimental-api-usage` is off in every repo, not only with
  `effectUi`: newer Effect APIs (`Glob`, `TextDiff`, `Xml`) are used on purpose,
  and Effect is pinned exactly, so they only change when the repo upgrades.
  
  Existing repos, in order:
  
  1. Bump the shoemaker packages to this release, run `bun install`, then
     `bun run shoemaker:sync`.
  2. Delete every `oxlint-disable` comment for
     `effecttsgo/experimental-api-usage`; each is now reported as an unused
     directive. Where a comment names other rules too, remove only this one.
  3. Delete any `'effecttsgo/experimental-api-usage': 'off'` in
     `oxlint.config.ts`; it is redundant.

- [`b8aae2b`](https://github.com/EthanShoeDev/shoemaker/commit/b8aae2bc0de070261a591edc83ef9bec4d2cadc3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A new lint rule, `detached-run/no-detached-effect-run`, reports
  `Effect.runPromise`, `runSync`, `runFork`, `runCallback` and their `Exit`
  forms where an Effect is what calls them. Such a run has a fiber of its own: it
  sees no service, logger or span of the Effect around it, and goes on when that
  one is interrupted.
  
  `effecttsgo/run-effect-inside-effect` already reports a run that a generator
  calls or pipes into. The new rule also finds the ones a generator passes on
  (`Arr.map(effects, Effect.runSync)`), the ones a named function hides, through
  any number of functions in the same file, and the ones in a callback of
  `Effect.*`, `Layer.*` or `Stream.*`. Entry points, managed runtimes and
  `Effect.run*With` are not reported, and vendored code is exempt.
  
  Existing repos, after `bun run lint:check` reports one:
  
  1. If the caller can take an Effect, return it and drop the `Effect.run*`.
  2. If a Promise or a plain callback is needed (a server's handler, a library's
     listener), run with what the Effect around it has:
     `const services = yield* Effect.context<R>()`, then
     `Effect.runPromiseWith(services)(effect)`. Pass `services` to the function,
     or declare the function inside the Effect.
  3. If what it runs is a plain function in `Effect.sync`, call the function, or
     use `Promise.try` where a Promise is expected.
  4. If the run is meant to outlive its caller, disable the line with that
     reason.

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
- Updated dependencies [[`b8aae2b`](https://github.com/EthanShoeDev/shoemaker/commit/b8aae2bc0de070261a591edc83ef9bec4d2cadc3), [`b8aae2b`](https://github.com/EthanShoeDev/shoemaker/commit/b8aae2bc0de070261a591edc83ef9bec4d2cadc3), [`0c65456`](https://github.com/EthanShoeDev/shoemaker/commit/0c65456656a92e56f343817490cb81023ce4e6e2)]:
  - shoemaker-oxlint-plugins@0.2.16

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
  - shoemaker-oxlint-plugins@0.2.15

## 0.2.14

### Patch Changes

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

- [`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Remove the `varlock` option, the `env-access/no-raw-env-access` rule, and its
  plugin from `shoemaker-oxlint-plugins`. Enable `effecttsgo/process-env-in-effect`
  at `error` so Effect code reads environment variables through `Config` while
  code outside Effect (Vite, Expo, plain scripts) may read `process.env`. Delete
  `varlock: true` from `oxlint.config.ts` if present.
- Updated dependencies [[`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24)]:
  - shoemaker-oxlint-plugins@0.2.14

## 0.2.13

### Patch Changes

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
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.13

## 0.2.12

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.12

## 0.2.11

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.11

## 0.2.10

### Patch Changes

- [`2485944`](https://github.com/EthanShoeDev/shoemaker/commit/24859442a6d3a873cb78fd860f75d5bacd08128f) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `no-restricted-imports` now bans packages Effect replaces, and the error says
  what to use: `jsonc-parser`, `json5`, `comment-json` and `strip-json-comments`
  (`Json5`), `yaml` and `js-yaml` (`Yaml`), `smol-toml`, `toml` and `@iarna/toml`
  (`Toml`), `zod` and `valibot` (`Schema`). Type imports and vendored code are
  exempt. Add more with the `bannedImports` option.
  
  In an existing repo, for each new error:
  
  1. Follow the error's help to replace the import.
  2. Keep the package only for what Effect lacks, such as writing YAML or TOML,
     editing a file without losing comments, or a library that needs Zod. Put
     `// oxlint-disable-next-line no-restricted-imports -- <reason>` above it.
  3. Once nothing imports the package, remove it from `package.json` and the
     catalog.
  4. If `oxlint.config.ts` sets `no-restricted-imports`, in `rules` or in an
     override, that block's options replace the shared bans for its files. Move
     each `rules` entry to `bannedImports` (`{ packages, importNames?, message }`;
     a `group` glob becomes its package names). In an override, set the rule to
     `restrictedImports([...effectReplacements, ...yours])`; both are exported
     from `shoemaker-oxlint-config`.
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.10

## 0.2.9

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.9

## 0.2.8

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.8

## 0.2.7

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.7

## 0.2.6

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.6

## 0.2.5

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.5

## 0.2.4

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.4

## 0.2.3

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.3

## 0.2.2

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.1

## 0.2.0

### Patch Changes

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Ignore `.external/` (reference repos cloned for agents to read) instead of
  `docs/cloned-repos-as-docs/`: generated repos gitignore it, and the shared
  oxlint, oxfmt and knip configs, jscpd and VS Code skip it.
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.1.1
