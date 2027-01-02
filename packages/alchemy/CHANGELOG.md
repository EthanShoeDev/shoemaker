# shoemaker-alchemy

## 0.2.21

### Patch Changes

- [`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `alchemy-shell` fixes, and less code of its own:
  
  - It loads a value whose name another one extends with a number: with `API_KEY`
    and `API_KEY_2` both set, neither was loaded.
  - The hidden prompt of `alchemy-shell set` no longer saves arrow keys, Ctrl+U
    or paste markers as part of the value. It now prints on standard output, and
    Esc cancels it too.
  - An invalid multi-line value is no longer partly printed by the check.
  - Piped output also hides a value's base64 and JSON-escaped forms.
  - A stalled or dropped request no longer blocks the Infisical browser login.
  - The SSH `waitFor` step fails with its own message, `onTimeout` included, when
    every probe hangs. It used to report only the last probe's timeout.
  
  `shoemaker-alchemy/shell` no longer exports `readHiddenLine`,
  `makeStreamMasker`, `maskByteStream`, `REDACTED`, `StreamMasker`,
  `alchemyShellCommand`, `makeCheckCommand`, `makeLoginCommand` or
  `makeSetCommand`. `makeAlchemyShellCommand` now includes the subcommands,
  `readPipedStdin` takes no arguments and reads Effect's `Stdio`, and `setSecret`
  and `CliHooks.readValue` use `Redacted` values.
  
  `runCli` and `runWithSecrets` print through Effect's `Stdio` and `Console`: provide
  those instead of the `writeStdout`, `writeStderr`, `stdinIsTty`, `stdoutIsTty` and
  `stderrIsTty` options, which are gone. `makeStderrLogger(write)` is now
  `stderrLogger`. `shoemaker-alchemy/ssh` no longer exports `parseSystemctlShow`.
  
  It now needs `alchemy` and `@alchemy.run/infisical` 2.0.0-beta.88 and `effect`
  4.2.0. The Gitea and Grafana providers never worked with beta.87.

- [`00c9390`](https://github.com/EthanShoeDev/shoemaker/commit/00c93906a411654b2d617837a3ccb25f782e4e4e) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Log in to Infisical in the browser.
  Full notes: [shoemaker@0.2.21](https://github.com/EthanShoeDev/shoemaker/blob/main/packages/cli/CHANGELOG.md#0221).

- [`442aed0`](https://github.com/EthanShoeDev/shoemaker/commit/442aed08e9fab16247af419f3915aaee3b18808c) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Add `Ssh.connectPerCall` to `shoemaker-alchemy/ssh`, for a provider that
  manages a device over SSH. It takes `Ssh.connect`'s options and returns `exec`
  and `run`, each call on a new connection.
  
  - `password` and `sudoPassword` are `Config`s, read once on the first call, so
    building the provider's layer needs no secrets.
  - `maxConnections` caps the connections open at once.
  - `run` returns stdout, and fails with the new `Ssh.CommandFailed` on a
    non-zero exit.

## 0.2.20

No changes in this release.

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

- [`2d8665b`](https://github.com/EthanShoeDev/shoemaker/commit/2d8665b4d5e22c9af5ec656c67dfcb8bb49900bf) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `Grafana.Dashboard` takes a dashboard Grafana exports as it is: a threshold
  step's `value`, and a range mapping's `from` and `to`, may be `null`
  (-Infinity, or +Infinity for `to`). Grafana's API documents typed them as
  numbers, though its own exports give every base threshold step
  `value: null`, so an exported dashboard failed to typecheck.

- [`985f119`](https://github.com/EthanShoeDev/shoemaker/commit/985f119776738b1d46a063e5644b44c4822a28e0) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `Grafana.DataSource` takes `isDefault`: whether it's the org's default data
  source, the one Explore and a new panel start on. Grafana keeps one, so making
  this one the default unsets the last. Absent, the stack leaves it as Grafana
  has it; before, an update through the classic API reset it, and one through
  the app-platform API dropped the data source's labels and annotations, its
  default label among them. Updates now keep them.

- [`b590381`](https://github.com/EthanShoeDev/shoemaker/commit/b590381b1d2998bc2bd1e93db72d06f461ea7009) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Add `shoemaker-alchemy/grafana`, Alchemy resources for what lives inside a
  Grafana instance: `Folder`, `Dashboard` (the v2 schema), `AlertRule`,
  `ContactPoint`, `NotificationPolicy` and `DataSource`. A deploy writes an
  object only when the declaration differs from what Grafana holds, and each
  write is locked to the version it read. The login is a `Grafana` profile
  (`alchemy profile edit --add Grafana`), or `GRAFANA_URL`, `GRAFANA_TOKEN` and
  `GRAFANA_NAMESPACE`.
  
  `DataSource` writes through Grafana's newer data source API where Grafana
  serves it (13.4, with the `datasource.useNewCRUDAPIs` feature toggle), and
  there marks the data source `readOnly` so the UI can't change it. Elsewhere,
  Grafana Cloud included, it writes through the classic `/api/datasources`.
  `Grafana.providers({ dataSources: 'app-platform' | 'classic' })` forces one.
  
  Add `shoemaker-alchemy/distilled-grafana`, the SDK those resources call:
  Grafana 13.4's app-platform APIs for folders, dashboards, alert rules,
  receivers, routing trees and data sources, plus the classic data source API, generated with distilled's code generator. It
  needs `@distilled.cloud/core` installed, at the version of your other
  `@distilled.cloud/*` packages.
  
  Nothing changes for existing repos: install `@distilled.cloud/core` only to
  use the new imports.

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

## 0.2.18

No changes in this release.

## 0.2.17

### Patch Changes

- [#22](https://github.com/EthanShoeDev/shoemaker/pull/22) [`595a4e5`](https://github.com/EthanShoeDev/shoemaker/commit/595a4e5a20ad9f39fccf2659928125dd4d24b0e4) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Provision hosts over SSH from a stack, ahead of Alchemy's `alchemy/Ssh` ([alchemy-run/alchemy#1862](https://github.com/alchemy-run/alchemy/pull/1862)):
  
  - **`shoemaker-alchemy/ssh`** exports `Provision`, `connect`, `make` (a recipe), `Steps` and `providers()`. A deploy runs the recipe only when its vars or files changed, and `alchemy drift` reports the steps that would change on the host.
  - **Recipes run only from the stack.** `Ssh.Provision` is the one way a recipe reaches a real host: `alchemy deploy --include <Row>` applies one, `alchemy drift` dry-runs them all. `Ssh.Testing.host` runs a recipe against a scripted host for tests. The README describes the layout: the host's module declares its `Ssh.Provision`, and the recipe has a directory of its own.
  - **Additions to the pull request:** `sudoPassword` for hosts whose sudo always asks, `password` logins on `connect`, `Steps.compose`, which runs `docker compose up -d` only when Compose would start or recreate a container, `Steps.firewalld`, `memo: false`, and keys from `Alchemy.KeyPair` (its PEMs work as they are, with `Ssh.openSshPublicKey` for an `authorized_keys` line) in place of `generateKeyPair`. `Steps.dnf` with `present` no longer upgrades packages that are already installed.
  - Repos that vendored `alchemy/Ssh` can delete their copy and import `shoemaker-alchemy/ssh`. A coding agent in such a repo:
    1. Replaces each `Ssh.Provision`'s `cwd` and `recipe: 'recipe.ts'` with `recipe: <the recipe>`, and gives each `Ssh.make` a `main: import.meta.url` and a `name` unique in its module.
    2. Rewrites `Ssh.Steps.compose.up(...)` to `Ssh.Steps.compose(...)` (its step kind is now `compose`).
    3. Deletes any standalone script that runs a recipe, and its package.json scripts; `alchemy deploy --include <Row>` and `alchemy drift` replace them.
    4. Moves each host's config and vars modules into the module that declares the host, passing outputs (the host's address, keys) rather than constants.
    5. Deploys once: rows written by the old copy lack the `recipe` attribute and re-run their recipe. Run `alchemy drift` only after that deploy.

- [`e450992`](https://github.com/EthanShoeDev/shoemaker/commit/e450992945f4ae354adf87f8044a2b8798705104) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - All of `shoemaker-alchemy` now meets the repo's oxlint, oxfmt and jscpd rules, with no folder exempt. Imports and behavior are the same; for code that reaches into the package:
  
  - Errors (`StoreError`, `StackSecretsError`, `MissingSecretsError`, `InvalidStageError`, `SecretInputError`, `SecretDefinitionsError`, `UnloadedSecretError`, `InvalidTimeoutError`, `LoadTimeoutError`) are `Schema.TaggedError`s, built with `X.make({ … })` rather than `new X({ … })`. Their tags are unchanged, so `catchTag` code keeps working.
  - A stack `secrets` entry that fails to build under `alchemy-shell` fails with `SecretsEntryError`, carrying the provider's message, in place of the provider's own error.
  - `loadStackSecrets`'s result carries the built `services` its stores run with, and `setSecret` takes a `Collection<StoreServices>`.

- [`e8bc22a`](https://github.com/EthanShoeDev/shoemaker/commit/e8bc22af2ec85bde5d69864f2fd0d56ce18e21a4) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Set a Gitea repository's Actions secrets and variables from a stack, as `@alchemy.run/github` does for GitHub:
  
  - **`shoemaker-alchemy/gitea`** exports `Secret`, `Secrets`, `Variable`, `Variables` and `providers()`. It needs `@distilled.cloud/forgejo`, an optional peer dependency, at the version of the other `@distilled.cloud/*` packages.
  - **Login:** `alchemy profile edit --add Gitea` stores the instance's URL and an access token. `GITEA_URL` and `GITEA_TOKEN`, when both are set, are used instead.
  - A secret or variable already in the repository needs `--adopt` the first time. Adopting or changing one clears its description in Gitea.

## 0.2.16

### Patch Changes

- [`647d455`](https://github.com/EthanShoeDev/shoemaker/commit/647d4550a3e8858c00089798191101e4e25e3514) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `alchemy-shell` gains two flags:
  
  - `--only NAME,...` passes the command the shell's environment plus just the
    named loaded values, without `ALCHEMY_STAGE`. It fails before starting the
    command on a name the stage didn't load, and before loading anything on a
    list that names nothing. A name listed twice is passed once.
  - `--timeout DURATION` (`5s`, `500ms`, `2m`) fails before starting the command
    when loading the stage's values takes longer. The command's own run time
    doesn't count.
  
  Together they let direnv load a few values into a dev shell without hanging it.
  The README shows the line and what it exposes: values loaded this way are
  unmasked, readable by every command in that shell (coding agents included),
  and override the stack's providers there, deploys included.

- [`c159d9d`](https://github.com/EthanShoeDev/shoemaker/commit/c159d9ddac03a72e446a19294cec763c93003bf5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Define secrets once, in TypeScript, then prove and set them:
  
  - **`shoemaker-alchemy/secrets`** exports `Secret`. `Secret.redacted(name, { description, schema?, stages?, filledBy? })` and `Secret.string(...)` return an Effect `Config` carrying its definition: Effect code reads the value with `yield*`. `Secret.optional(...)` makes a missing value read as `Option.none()`. Values are non-empty unless the schema accepts `""`. `Secret.all([modules], { store })` collects every exported definition; export it from the stack entrypoint as `secretDefinitions`. The entry imports only `effect`, so Workers can bundle it.
  - **`alchemy-shell check --stage <stage>`** reports every definition that applies to the stage as present, unset, missing, empty or invalid, with its description, and exits 1 on any failure. It counts only what the stack's sources hold, never prints a value, and lists loaded names no definition names without failing.
  - **`alchemy-shell set NAME --stage <stage>`** writes a value a person holds from standard input (or a prompt that doesn't echo), trimming one trailing newline unless `--raw` is passed. It refuses undefined names, values the stack fills, stages the definition excludes, empty or invalid values, and an existing value without `--replace`. It logs where it wrote, never the value.
  - **Commands check first.** With `secretDefinitions` exported, `alchemy-shell -- <command>` checks the stage's definitions before starting the command (only the `--only` names under `--only`); `--no-check` skips it. A stack without the export behaves as before.
  - **`InfisicalStore`** in `shoemaker-alchemy/infisical` writes through the same profile login and host guard reading uses.
  
  Never `echo` a value into `set`: pipe a file, or type it at the prompt.

- [`e1aa229`](https://github.com/EthanShoeDev/shoemaker/commit/e1aa2297c3ebdedc20bd39b34c3d7bbc07c30b87) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Read a stage's secrets inside an Effect program, with no wrapper process:
  
  - **`shoemaker-alchemy/stack-secrets`** exports `StackSecrets`. `StackSecrets.layer({ stage, require?, profile?, entrypoint? })` replaces a program's configuration with one stage's, built from the stack entrypoint's `secrets` list as a deploy of that stage builds it (entries in order, each over what came before, later winning). Every `Config` read, a yielded `Secret` included, answers from that stage. Nothing is written to `process.env`, and state is never opened.
  - **The shell is never a source.** `Secrets.ProcessEnv` entries are dropped and none is appended, so a dev value exported in the shell can't stand in for prod's. Entries still log in from the shell's `INFISICAL_TOKEN`, `INFISICAL_IDENTITY_ID` and OIDC variables, as in a deploy.
  - **`require`** checks the definitions a program needs when the stage loads, and fails once for every missing, empty or invalid one, with descriptions and never a value. A definition's `stages` don't exempt it; an absent `Secret.optional` passes.
  - **Two stages in one program:** `StackSecrets.loader()` with `StackSecrets.at(stage, { require? })`. Each stage and the entrypoint load once.
  - **Profile:** the `profile` option, else the entrypoint's `alchemyProfile` export, else `$ALCHEMY_PROFILE`, else Alchemy's default.
  - **`alchemy-shell`** shares the new module's loading setup and behaves as before. `STAGE_NAME_PATTERN`, `InvalidStageError` and `secretsServices` are no longer exported from `shoemaker-alchemy/shell`. `formatFinding` moved from `shoemaker-alchemy/shell` to `SecretCheck` in `shoemaker-alchemy/secrets`.

## 0.2.15

No changes in this release.

## 0.2.14

### Patch Changes

- [`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Add the `alchemy-shell` CLI (`shoemaker-alchemy/shell`) for running any local
  command with the secrets declared by an Alchemy stack's `secrets` list for a
  chosen stage, without planning, deploying or opening state.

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

## 0.2.13

### Patch Changes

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
