# shoemaker-admin

## 0.1.9

No changes in this release.

## 0.1.8

No changes in this release.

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

## 0.1.6

### Patch Changes

- [`8ddd4a8`](https://github.com/EthanShoeDev/shoemaker/commit/8ddd4a8f0e247f56b03092c586b6a44aa974c123) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The admin's layers are module-level exports, so bundlers can tree-shake them:
  `AdminAccess.layer(options)` is now `adminAccessLayer(options)` (from
  `shoemaker-admin/server`), and `AtomicWrites.layer` is now `AtomicWritesLive`
  (from `shoemaker-admin/sql`).
  
  Existing repos: rewrite each `AdminAccess.layer(` to `adminAccessLayer(` and
  each `AtomicWrites.layer` to `AtomicWritesLive`, importing the new names from
  the same entry points.

## 0.1.5

No changes in this release.

## 0.1.4

No changes in this release.

## 0.1.3

No changes in this release.

## 0.1.2

### Patch Changes

- [`e42fbee`](https://github.com/EthanShoeDev/shoemaker/commit/e42fbeec8d9eff088a9ad5caf23ca62aa40b4f25) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `adminPlugin(defineAccess(...))` typechecks against the published package, and
  its result can be exported from a project that emits declarations.
  
  - 0.1.1's declarations wrote `defineAccess`'s `ac` out as an object type, which
    TypeScript could not match to Better Auth's `AdminOptions['ac']`. It is now
    Better Auth's own `AccessControl` type.
  - `adminPlugin` returns the new exported type `AdminPlugin`, so
    `export const plugin = adminPlugin(access)` no longer fails with "cannot be
    named" (TS4023, TS2883). `AdminPluginBrand`, `GuardedOptions` and
    `PluginAccess` are exported too.
  
  Existing repos that worked around it with casts or a hand-written plugin type:
  
  1. Update `shoemaker-admin` and run `bun install`.
  2. Where `adminPlugin` is called, pass the access object directly
     (`export const plugin = adminPlugin(access)`). Delete the casts of
     `access.ac` and `access.roles` to `AdminOptions[...]`, any hand-written
     type for the plugin, their comments, and any lint disable on them, along
     with an `AdminOptions` import nothing else uses.
  3. Run the repo's typecheck.

## 0.1.1

### Patch Changes

- [`8569fe3`](https://github.com/EthanShoeDev/shoemaker/commit/8569fe3cadded6c21c1573195c39e4b530c920ef) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `shoemaker-admin`: the admin core. Access checks, the audit log, and listing,
  viewing, banning and impersonating users, without UI. The package README
  describes each piece.
  
  To adopt it in a project that has its own admin API over Better Auth:
  
  1. Move to Effect 4.1.5, Alchemy 2.0.0-beta.87 and Better Auth 1.7.15 or later:
     every pin, root `overrides` entry and version-named patch of their families.
     Make every check pass before changing anything else.
  2. Add `shoemaker-admin` to the catalog, and to each package that imports it:
     the admin contract, the API, the admin app and the root, whose
     `alchemy.run.ts` uses `/alchemy` and `/sql`.
  3. Replace the access file with `defineAccess` (README 1). Keep statement and
     role names. Drop what Better Auth and the products bring: the
     `defaultStatements` and `adminAc` spreads, and your `audit` statement. `can`
     and `requires` come from what `defineAccess` returns. List only permissions the public app checks and no admin endpoint
     needs on its own in `publicStatements`.
  4. Replace Better Auth's `admin({ ac, roles, ... })` with `adminPlugin(access)`,
     and `auth.fetch` with `authHandler(auth)` at every place requests
     reach Better Auth (`/api/auth` and `/.well-known/oauth-*`), inside any throttling or OAuth rules (README 2). Delete the code that
     closed or audited its admin endpoints.
  5. In your admin contract, delete the users (list, get, ban, unban, impersonate)
     and audit endpoints, and your own `AdminAuth`, `CurrentAdmin` and its actor
     schema, `RequiredPermissions`, `Forbidden` and `UserNotFound`; import the
     package's. Use the package's `Unauthorized` in the admin contract only: one
     that your public API also uses stays there. Write permissions with
     `access.requires(...)`, and annotate each remaining write with `Audited`,
     keeping its action name (README 4). Handlers that looked a user up through
     Better Auth read `UserDirectory`, taken
     where the group is built.
  6. Serve your admin API with `adminApi`, mount `UsersLive` and `AuditLive` under
     the prefix the old endpoints had, and pass the admin's origins in from
     where the server is built: the deployed one, the ones `alchemy dev` serves
     the admin on, and the tests' (README 3). In handlers, replace the audit call with `AuditTrail`.
  7. Add an endpoint of your own for the project data the users list and the user
     page showed (plan, usage), under its own permission and a path the products
     don't use, and join the two in those pages. `role` is now `roles`, a list.
     The admin app has a client for each API, decides by `access.can` and not by
     the name `admin`, and no longer takes every `Forbidden` for a lost session:
     banning yourself is one too.
  8. Add `migrateHost` to the API Worker and `grantAdmins` to the stack (README
     5), remove your own promotion Action, and move its list to `ADMIN_EMAILS` in
     the remote secrets store, declared in `.env.schema`. Leave the old migration that made `admin_audit_log` where it is.
  9. Remove the old middleware, the audit half of the old store (its other
     queries stay), and the tests of both. Test databases also run
     `runMigrations(adminMigrations)`, and tests that write to the admin API send
     a listed `Origin`. Update the project's own docs.
  
  What changes in behavior:
  
  - A write needs a listed origin, and one without an `Origin` is refused.
  - Promotion keeps an account's other roles.
  - Users and project data load separately.
  - The audit cursor is `cursor`, opaque, and no longer skips entries that share a
    timestamp.
  - Stopping an impersonation records the admin's email too.
  - Banning needs no reason, banning or impersonating yourself is 403, and a
    banned user can't be impersonated.
  - Banning an admin also ends the sessions they started by impersonation.
  - Unbanning a user who is not banned leaves no entry.
  - An impersonation never outlives its hour.
  
  Rolling back is reverting the commit: the audit table keeps its old columns, and
  old code reads and writes it.

- [`8569fe3`](https://github.com/EthanShoeDev/shoemaker/commit/8569fe3cadded6c21c1573195c39e4b530c920ef) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Admins can set a user's roles, invite users, email password links and delete
  users. The last three are optional: a project declares the ones it supports
  (package README, "Optional operations").
  
  To adopt the package in a project whose users page calls Better Auth's admin
  endpoints from the browser, first do steps 1 to 3 of the changeset that
  introduced `shoemaker-admin`; Better Auth's client plugin takes `ac` and `roles`
  from `access` until step 5 removes it. Then, **in one commit, because it breaks such a
  page on its own**:
  
  1. Find every caller of a Better Auth admin endpoint: search for
     `/api/auth/admin`, `'/admin/` and `admin.` on every auth client, mobile apps
     and tests included. List them in the commit message.
  2. Do the remaining steps of that changeset, so `authHandler` closes those
     endpoints. Build the layers where the Better Auth instance is made, if your
     own auth service hides it; a schema-generating script shares `adminPlugin`.
     Better Auth may stay on Drizzle, while the audit log takes a `SqlClient`.
     Stopping an impersonation stays open where it is.
  3. Set Better Auth's `baseURL`, in development too, and make
     `sendResetPassword` reject when sending fails. Put the origins of the pages that links land on
     in `trustedOrigins`, and add `passwordLinksLayer(auth)`.
  4. Mount `usersLive({ invite, passwordLink, delete })` with what the project
     supports, and `linkTo` each landing page.
  5. Move the page to the users client: `listUsers`, `createUser`, `setRole`,
     `banUser`, `unbanUser`, `impersonateUser` and `removeUser` of Better Auth's
     client, and any `requestPasswordReset` it calls for another user.
  6. Page through users, 100 at most per request. `roles` is a list, and
     `setRoles` takes the whole of it, so adding one sends the others too.
  7. Show an invite's `linkSent: false` as "send a password link". Hide the
     actions on the admin's own row, and offer what `users.operations` names.
  8. Give every test client that writes a listed `Origin`, and move tests that
     call closed endpoints to the users API.
  
  What changes in behavior: every action is audited and needs its permission;
  changing roles ends impersonations as and by that user; `setRoles` refuses your
  own account and roles the project does not define.
