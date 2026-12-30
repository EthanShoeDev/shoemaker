---
'shoemaker-alchemy': patch
---

`alchemy-shell` fixes, and less code of its own:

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
