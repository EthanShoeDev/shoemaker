---
'shoemaker-alchemy': patch
---

Read a stage's secrets inside an Effect program, with no wrapper process:

- **`shoemaker-alchemy/stack-secrets`** exports `StackSecrets`. `StackSecrets.layer({ stage, require?, profile?, entrypoint? })` replaces a program's configuration with one stage's, built from the stack entrypoint's `secrets` list as a deploy of that stage builds it (entries in order, each over what came before, later winning). Every `Config` read, a yielded `Secret` included, answers from that stage. Nothing is written to `process.env`, and state is never opened.
- **The shell is never a source.** `Secrets.ProcessEnv` entries are dropped and none is appended, so a dev value exported in the shell can't stand in for prod's. Entries still log in from the shell's `INFISICAL_TOKEN`, `INFISICAL_IDENTITY_ID` and OIDC variables, as in a deploy.
- **`require`** checks the definitions a program needs when the stage loads, and fails once for every missing, empty or invalid one, with descriptions and never a value. A definition's `stages` don't exempt it; an absent `Secret.optional` passes.
- **Two stages in one program:** `StackSecrets.loader()` with `StackSecrets.at(stage, { require? })`. Each stage and the entrypoint load once.
- **Profile:** the `profile` option, else the entrypoint's `alchemyProfile` export, else `$ALCHEMY_PROFILE`, else Alchemy's default.
- **`alchemy-shell`** shares the new module's loading setup and behaves as before. `STAGE_NAME_PATTERN`, `InvalidStageError` and `secretsServices` are no longer exported from `shoemaker-alchemy/shell`. `formatFinding` moved from `shoemaker-alchemy/shell` to `SecretCheck` in `shoemaker-alchemy/secrets`.
