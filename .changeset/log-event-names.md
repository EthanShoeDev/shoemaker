---
'shoemaker-oxlint-plugins': patch
'shoemaker-oxlint-config': patch
'shoemaker-admin': patch
'shoemaker-edgehog': patch
'shoemaker-alchemy': patch
'shoemaker-utils': patch
'shoemaker-spanoptic': patch
---

An Effect log now names its event, lowercase and dotted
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
