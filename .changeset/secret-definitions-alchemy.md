---
'shoemaker-alchemy': patch
---

Define secrets once, in TypeScript, then prove and set them:

- **`shoemaker-alchemy/secrets`** exports `Secret`. `Secret.redacted(name, { description, schema?, stages?, filledBy? })` and `Secret.string(...)` return an Effect `Config` carrying its definition: Effect code reads the value with `yield*`. `Secret.optional(...)` makes a missing value read as `Option.none()`. Values are non-empty unless the schema accepts `""`. `Secret.all([modules], { store })` collects every exported definition; export it from the stack entrypoint as `secretDefinitions`. The entry imports only `effect`, so Workers can bundle it.
- **`alchemy-shell check --stage <stage>`** reports every definition that applies to the stage as present, unset, missing, empty or invalid, with its description, and exits 1 on any failure. It counts only what the stack's sources hold, never prints a value, and lists loaded names no definition names without failing.
- **`alchemy-shell set NAME --stage <stage>`** writes a value a person holds from standard input (or a prompt that doesn't echo), trimming one trailing newline unless `--raw` is passed. It refuses undefined names, values the stack fills, stages the definition excludes, empty or invalid values, and an existing value without `--replace`. It logs where it wrote, never the value.
- **Commands check first.** With `secretDefinitions` exported, `alchemy-shell -- <command>` checks the stage's definitions before starting the command (only the `--only` names under `--only`); `--no-check` skips it. A stack without the export behaves as before.
- **`InfisicalStore`** in `shoemaker-alchemy/infisical` writes through the same profile login and host guard reading uses.

Never `echo` a value into `set`: pipe a file, or type it at the prompt.
