---
'shoemaker-oxlint-config': patch
'shoemaker-oxlint-plugins': patch
'shoemaker': patch
'shoemaker-alchemy': patch
'shoemaker-admin': patch
'shoemaker-board': patch
'shoemaker-edgehog': patch
'shoemaker-spanoptic': patch
'shoemaker-utils': patch
---

New Effect rules in `shoemaker-oxlint-plugins`, on at `error` in the shared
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
