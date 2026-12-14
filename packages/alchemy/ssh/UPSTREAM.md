# `ssh/`: ahead of `alchemy/Ssh`

Upstream pull request:
[alchemy-run/alchemy#1862](https://github.com/alchemy-run/alchemy/pull/1862),
"feat(ssh): provision hosts over SSH with idempotent recipes" (open). It adds
`alchemy/Ssh`: `Ssh.connect` over the system `ssh`, and `Ssh.Provision`, a
resource that converges a host to a recipe of check/apply steps.

`src/` is the pull request's `packages/alchemy/src/Ssh` at `667d157`
(`feat/ssh-provision`), written against Alchemy `2.0.0-beta.88`, with its
relative imports of Alchemy internals rewritten to `alchemy/*` subpaths
(`Command/Memo`, `Command/Redaction`, `Diff`, `Provider`, `Resource`,
`Util/Node`, `Util/sha256`), which beta.88 exports. Its optional props also
take `undefined`, for `exactOptionalPropertyTypes`. The pull request's
`Hetzner/Ssh.ts` and `Hetzner/Server.ts` changes, which move Hetzner's SSH
client onto `Ssh.connect`, aren't here: Hetzner keeps its own.

The tests in `test/ssh-*.test.ts` are the pull request's `test/Ssh`, on
`@effect/vitest` instead of Alchemy's test harness. Its Docker test deploys
through `Deploy.deploy` and an in-memory state, and runs when `docker info`
succeeds.

## What differs from the pull request

Each should go into the pull request before this folder is deleted.

- **`sudoPassword`** on `ConnectOptions` and `ProvisionProps`, for hosts
  whose sudo always prompts, such as Synology DSM. `sudo` commands then run
  `sudo -k -S -p ''`, with the password as stdin's first line, ahead of the
  env payload and the command's own input. `-k` makes sudo ask every time, so
  a cached timestamp can't let the password fall through to the command.
  Without it, `sudo -n` as upstream.
- **`password`** on `ConnectOptions`: log in with a password, for a host with
  no key of ours (a router's root). An askpass script in the session's
  private temp directory hands it to `ssh` from the child's environment, so it
  is never in argv or on a TTY, and `BatchMode` is off for that session only.
  Not on `ProvisionProps`.
- **`Ssh.Steps.compose`**: a Compose project brought up with
  `docker compose up -d`, only when Compose itself would change something
  (`ps` for missing or stopped services, then `up --dry-run` for containers
  it would recreate). An earlier draft named it `Ssh.Steps.compose.up`, with
  kind `compose.up`; here it is a flat step like the others, kind `compose`.
- **`read` of a removed recipe.** When the recipe module a state row records
  no longer exists, `read` returns nothing (the resource reads as absent)
  instead of failing, so `alchemy drift` reports the row rather than failing
  the stack.

Earlier drafts of this layer also read an unreachable host or invalid vars as
absent. The pull request fails `read` on those, and so does this folder.

## Deleted when

Alchemy ships `alchemy/Ssh` with `sudoPassword`, `password` and a compose
step, or with what a host needs instead. Change `shoemaker-alchemy/ssh`
imports to `alchemy/Ssh`. The resource type is `Ssh.Provision` in both, so
state carries over; check that the attributes (`recipe`, `hash`, `pending`)
still match.
