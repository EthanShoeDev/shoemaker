---
'shoemaker-alchemy': patch
---

`alchemy-shell` gains two flags:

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
