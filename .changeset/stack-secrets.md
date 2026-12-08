---
'shoemaker': patch
---

Effect scripts read a stage's secrets in their own process with
`StackSecrets.layer` from `shoemaker-alchemy/stack-secrets`, instead of
running under `bun run shell`.

- **`infra/infisical.ts`** exports `alchemyProfile`, set from
  `infra.profile` (or `undefined`), and new repos' `alchemy.run.ts`
  re-exports it, so a script run directly logs in with the same profile the
  package scripts pass to `--profile`.
- **AGENTS.md** tells agents that an Effect script provides
  `StackSecrets.layer({ stage, require })` listing the definitions it reads
  and runs directly with `bun`, that a script reading two stages uses
  `StackSecrets.loader()` and `StackSecrets.at(stage)`, and that
  `bun run shell` is for commands outside Effect.
- **README** says which way each kind of command reads secrets.

Existing repos with `secrets: 'infisical'`, in order:

1. Bump `shoemaker` and `shoemaker-alchemy` to this release, run
   `bun install`, then `bun run shoemaker:sync`. Sync rewrites
   `infra/infisical.ts`, which gains `alchemyProfile`.
2. `alchemy.run.ts` is a starter file sync never rewrites. Add after
   `secretDefinitions`:

   ```ts
   // The profile shoemaker-alchemy/stack-secrets logs in with when a script
   // reads a stage itself.
   export { alchemyProfile } from './infra/infisical.ts';
   ```

3. For each Effect script a package script runs as
   `bun run shell --stage <stage> -- bun <script>`:
   1. Provide the stage at the script's entry, listing every `Secret` it
      reads:

      ```ts
      import { StackSecrets } from 'shoemaker-alchemy/stack-secrets';

      program.pipe(
        Effect.provide(
          StackSecrets.layer({ stage: 'prod', require: [MacSigningP12, PackageRegistryToken] }),
        ),
      );
      ```

   2. Change the package script to `bun <script>`, without the
      `bun run shell --stage <stage> --` prefix.
   3. If the script reads a value through plain `process.env` or an inline
      `Config` read of a name no definition covers, define it with `Secret`
      in `secrets.ts` and read the definition.
   4. Leave commands outside Effect (shell scripts, build tools) on
      `bun run shell`.
4. A CI job that ran such a script under `alchemy-shell` runs it directly,
   with the same login variables (`INFISICAL_IDENTITY_ID` and its OIDC
   token, or `INFISICAL_TOKEN`).
5. Prove it: run `bun run secrets:check --stage <stage>`, then the script. A
   missing value now fails before the script's first step, naming every
   missing definition.

Rollback: remove the layer and restore the `bun run shell --stage <stage> --`
prefix.
