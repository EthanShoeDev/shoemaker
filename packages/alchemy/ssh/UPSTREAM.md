# `ssh/`: ahead of `alchemy/Ssh`

Upstream pull request:
[alchemy-run/alchemy#1862](https://github.com/alchemy-run/alchemy/pull/1862),
"feat(ssh): provision hosts over SSH with idempotent recipes" (open). It adds
`alchemy/Ssh`: `Ssh.connect` over the system `ssh`, and `Ssh.Provision`, a
resource that converges a host to a recipe of check/apply steps.

`src/` began as the pull request's `packages/alchemy/src/Ssh` at `667d157`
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

Each should go into the pull request before this folder is deleted. Upstream
has since made `packages/alchemy` provider-free (its `AGENTS.md`, "Package
boundaries"), so the pull request also has to move to a package of its own
(`@alchemy.run/ssh`), with Hetzner's SSH client left in `packages/hetzner`.

Additions:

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
- **`Ssh.connectPerCall`**, and `CommandFailed`: `exec` and `run` for a
  provider that manages a device over SSH (a router, a NAS). Each call opens a
  connection of its own, `password` and `sudoPassword` are `Config`s read once
  on the first call, and `maxConnections` caps how many are open. `run` fails
  with `CommandFailed` on a non-zero exit, with the session's secrets
  scrubbed.
- **`Ssh.Steps.compose`**: a Compose project brought up with
  `docker compose up -d`, only when Compose itself would change something
  (`ps` for missing or stopped services, then `up --dry-run` for containers
  it would recreate). Upstream's `@alchemy.run/docker` has no Compose
  resource to defer to.
- **`Ssh.Steps.firewalld`**: one zone's services and ports, the `ufw` step's
  counterpart on Fedora and RHEL.
- **`memo: false`** runs the recipe on every deploy, and `hash` is then
  absent, as `Command.Exec`'s `memo`.
- **`nuke: { skip: true }`** on the provider, so `alchemy unsafe nuke` passes
  a row by instead of reporting it "deleted but still there".
- **`Ssh.Testing`**: a scripted host that records commands, and
  `host.run(recipe, { vars, mode })`. The pull request's `Ssh.run` is not
  exported: a recipe runs against a real host only through `Ssh.Provision`.

Fixes:

- **`dnf` `present`** installs only the missing packages. The pull request's
  `dnf install` of every package upgrades the ones already installed.

Closer to Alchemy and Effect:

- Shell words are quoted by `effect/process/CommandLine` (a safe word stays
  bare, a NUL byte is a defect) instead of a hand-written single-quote.
- Secrets are found with `alchemy/Util/Redaction`'s `collectRedactedSecrets`
  and scrubbed with its `redactText`, the functions `Command.Exec`'s redactor
  is built from, so a secret nested in a redacted object or number is caught.
- `exec`, `upload`, `waitForSsh`, `execute` and the runner are named
  `Effect.fn`s (spans `Ssh.exec`, `Ssh.upload`, `Ssh.waitForSsh`, `Ssh.step`,
  `Ssh.recipe`) with their attributes annotated on the span; `Ssh.step.<kind>`
  is now `Ssh.step` with a `kind` attribute.
- `AuthenticationFailed`, `HostKeyMismatch`, `SudoRefused`, `InvalidEnvName`,
  `VarsInvalid`, `HandlerUnknown` and `RecipeNotFound` are marked
  `UserFacingError`, so the CLI prints their message alone.
- Keys come from `Alchemy.KeyPair` instead of the pull request's
  `Ssh.generateKeyPair`, as DigitalOcean's `SshKey` takes them:
  `privateKey` accepts its ed25519 PKCS#8 PEM as it is (converted to an
  OpenSSH key for `ssh -i`), `Ssh.openSshPublicKey` turns its SPKI PEM into an
  `authorized_keys` line for `Output.mapEffect`, and `Ssh.providers()`
  registers `KeyPair` as AWS's, Cloudflare's and DigitalOcean's do. The
  conversion runs on `effect/crypto`'s `KeyFormat`, not `node:crypto`.
- Drift loads a recipe module again through `Ssh.RecipeLoader`, a
  `Context.Reference` whose default is a dynamic import, as Alchemy loads a
  stack through `StackModuleLoader`; a test swaps it for a module in memory.
- stdin goes to `ssh` as a stream of its parts rather than one copied array,
  and an uploaded byte array is staged with `makeTempFileScoped`.

Earlier drafts of this layer read an unreachable host, invalid vars or a
removed recipe module as absent. Alchemy reads an absent row as a deleted
resource, so drift would try to recreate it; the pull request fails `read`
instead, and drift reports that one row. So does this folder.

## Porting back to the pull request

Here the folder meets this repo's oxlint, oxfmt and jscpd. Upstream's rules
are fewer and its style differs, so a port back to the pull request undoes
these, in order:

1. Rename files to upstream's PascalCase, named for the module:
   `client.ts` → `Client.ts`, `steps/` → `Steps/`,
   `steps/managed-block.ts` → `Steps/ManagedBlock.ts`,
   `steps/authorized-key.ts` → `Steps/AuthorizedKey.ts`,
   `steps/wait-for.ts` → `Steps/WaitFor.ts`, and so on; `internal/` keeps its
   name. Fix the relative imports to match.
2. Errors back to `Data.TaggedError('Ssh.X')<{ … }>` built with `new`: drop
   `Schema.TaggedError`, the `{ readonly brand: unique symbol }` argument and
   `.make`. `Schema.Finite` fields become `number`. Where code tests an error
   with `Schema.is(X)`, `instanceof X` is upstream's form.
3. `Provision` back to `export interface Provision extends Resource<…> {}`.
4. Service keys back to upstream's names: `'Ssh.Client'`,
   `'Ssh.RunContext'`, `'Ssh.RecipeLoader'`, in place of the deterministic
   paths.
5. Native methods where this repo asks for `effect/Array`, `effect/String`
   and `effect/Record` (`.split`, `.join`, `.trim`, `.indexOf`,
   `Object.fromEntries`, `.at(-1)`), and the `Option` plumbing they brought
   (`Option.getOrElse(Str.lastIndexOf(…), () => -1)` is
   `.lastIndexOf(…)`). Keep the bash command strings byte-identical:
   `test/ssh-steps.test.ts` pins them.
6. `typeof x === 'string'` where this repo has `Predicate.isString`, and
   truthiness where it has `=== true`, `!== undefined` or `.length > 0`, only
   where the meaning stays the same.
7. Drop the two `lazy-effect` disables (the rule is off upstream) and the
   `// dynamic-import --` comment on `RecipeLoader`'s default.
8. `Outcome` can stay a `Data.taggedEnum` (this repo's lint asked for it) or
   go back to a plain `{ _tag }` union, as upstream writes most of its own.
9. Format with upstream's `.oxfmtrc.json` (double quotes, width 100, sorted
   imports) and run its `oxlint` with `typeAware`.

The behavior is the same either way; the tests in `test/ssh-*.test.ts` port
with the paths changed.

## Deleted when

Alchemy ships `alchemy/Ssh` (or `@alchemy.run/ssh`) with the additions
above, or with what a host needs instead. Change `shoemaker-alchemy/ssh`
imports to `alchemy/Ssh`. The resource type is `Ssh.Provision` in both, so
state carries over; check that the attributes (`recipe`, `hash`, `pending`)
still match.
