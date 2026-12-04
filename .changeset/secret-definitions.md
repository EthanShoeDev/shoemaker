---
'shoemaker': patch
---

Secrets defined in TypeScript, proven and set from the repo, and local state
for repos that only use secrets.

- **Definitions.** With `secrets: 'infisical'`, sync creates a root
  `secrets.ts` starter file for values a person holds that scripts, builds,
  tools and CI read, and new repos' `alchemy.run.ts` exports
  `secretDefinitions`, collecting it and shoemaker's own definitions
  (`STATE_DATABASE_URL` under Postgres state, which the stack now reads
  through that definition).
- **`secrets:check` and `secrets:set`.** Root scripts for
  `alchemy-shell check` and `alchemy-shell set` (with `--profile` when
  `infra.profile` is set). `bun run shell` checks a stage's definitions
  before starting a command.
- **`infra/infisical.ts`** exports `infisicalTarget(stage)`, which
  `stageSecrets` reads from and the new `infisicalStore` writes to,
  `ownedSecrets`, and `StateDatabaseUrl` under Postgres state.
- **Local state for repos that deploy nothing.** `secrets: 'infisical'` now
  accepts `state: 'local'` when `deploy` is `'none'` and `infra.ci` is
  unset: loading secrets never touches state. `init` asks about secrets for
  such a repo, and `adopt` infers it. The generated stack says beside its
  state store that local state holds nothing while the stack makes no
  resources.
- **AGENTS.md** tells agents to define each secret once with `Secret` beside
  its reader (or in `secrets.ts`), to prove a stage with `secrets:check`, to
  set values by piping a file into `secrets:set` and never by `echo`, and to
  mark a value a stack writes `filledBy: 'stack'`.
- **README.** A new "Secrets and state" section says which state store each
  kind of repo needs, what local state means across machines, how repos share
  one remote store, how to define, check and set secrets, how CI outside
  GitHub logs in, and how to use or adopt an existing Infisical project.

Existing repos with `secrets: 'infisical'`, in order:

1. Bump `shoemaker` and `shoemaker-alchemy` to this release, run
   `bun install`, `bun run shoemaker:sync` and `bun install` again. Sync
   rewrites `infra/infisical.ts`, creates `secrets.ts` if it is missing, and
   adds the `secrets:check` and `secrets:set` scripts.
2. `alchemy.run.ts` is a starter file sync never rewrites. Add to it:

   ```ts
   import { Secret } from 'shoemaker-alchemy/secrets';

   import {
     infisicalStore,
     ownedSecrets,
     stageSecrets,
   } from './infra/infisical.ts';
   import * as RootSecrets from './secrets.ts';

   // after the default export:
   export const secretDefinitions = Secret.all([RootSecrets, ownedSecrets], {
     store: infisicalStore,
   });
   ```

   With Postgres state, also import `StateDatabaseUrl` there and pass it as
   the store's URL: `postgresState({ url: StateDatabaseUrl })`.
3. For each value a person holds, define a `Secret` in the package that reads
   it (or in `secrets.ts` for scripts, builds and tools), with a description,
   and replace each inline `Config.Redacted('NAME')` or `Config.String('NAME')`
   read of it with the definition (`yield* Name`). Add each package module
   that defines one to the `Secret.all` list.
4. For each value a stack writes with `Infisical.Secret` for the repo's own
   code, give the reader's definition `filledBy: 'stack'`, and in the stack
   write under `Secret.nameOf(TheDefinition)` instead of a repeated string.
5. Run `bun run secrets:check --stage prod`, and once at a dev stage
   (`bun run secrets:check`). Fill what is missing with
   `bun run secrets:set NAME --stage <stage> < file`, never with `echo`.
6. Add `bun run secrets:check --stage prod` to CI before deploys and releases.
7. A repo whose stack makes no resources may set `infra.deploy: 'none'` and
   `infra.state: 'local'` (with no `infra.ci`), sync, and point
   `alchemy.run.ts` at `Alchemy.localState()`. Read the README's "Local state
   across machines" first.

Removing the `secretDefinitions` export turns the check and `set` off again;
the definitions keep reading as plain `Config`.
