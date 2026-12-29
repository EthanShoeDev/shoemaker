---
name: secrets
description: Define, read, set and publish secrets in a repo whose Alchemy stack loads them from Infisical (`shoemaker-alchemy`). Use before adding or renaming a secret, writing a script that reads a stage's values, passing a value a stack creates to other code, or when a command fails for a missing value.
---

# Secrets from the Alchemy stack

The stack's `secrets` list (`infra/infisical.ts`) is the only source of secrets for deploys, local app processes and one-off commands. `bunx shoemaker doctor` checks these rules.

## Define

Define each secret once with `Secret` (`shoemaker-alchemy/secrets`), beside the code that reads it:

```ts
export const DatabaseUrl = Secret.redacted('DATABASE_URL', { description: 'The app database' });
```

- Add `schema`, `stages` or `Secret.optional(...)` when the value needs them.
- Effect code reads it by yielding the definition (`yield* DatabaseUrl`), never with an inline `Config` read of the same name.
- Code outside Effect (Vite, Expo, plain scripts) reads `process.env`, which the runner fills.
- `secretDefinitions` in `alchemy.run.ts` collects every module that defines one: add a new package's module there.

## Read

- **An Effect script** provides `StackSecrets.layer({ stage: 'prod', require: [...] })` (`shoemaker-alchemy/stack-secrets`), listing every definition it reads so a missing value fails before any work, and runs directly with `bun`, never in `bun run shell`. The layer ignores the shell's environment, so a dev value exported there can't stand in for prod's. A script that reads two stages provides `StackSecrets.loader()` and reads each with `StackSecrets.at(stage)`.
- **Any other command** runs under `bun run shell --stage <stage> -- <command>` (default stage `dev_$USER`). Your own shell expands a `$VAR` in that line before anything is loaded, so refer to loaded values inside `sh -c '...'`: `-- sh -c 'psql "$DATABASE_URL"'`. Piped output shows loaded values as `<redacted>`.
- Alchemy itself, and any `infra:*` script, never goes in the runner: it loads `infra/infisical.ts` on its own.

## Check and set

- `bun run secrets:check --stage <stage>` proves every definition a stage needs has a valid value, without printing any.
- `bun run secrets:set NAME --stage <stage> < file` sets one. Pipe a file or let the user type it at the prompt; an `echo` or a command line leaves it in shell history and the transcript.

## Who writes it and who reads it

- **A person holds it** (a third-party API key, a database URL): define it in the module or layer that uses it, or in root `secrets.ts` for scripts, builds, tools and CI. Other code imports that definition. Ask the user to set a missing value with `secrets:set` or in the Infisical UI.
- **A stack creates it for a runtime it deploys** (a Worker, a Lambda): bind it, don't publish it. Pass the resource's `Output` in the Worker's `env`. A process `bun run shell` starts (a Bun app's `dev`, a script) is not such a runtime.
- **A stack creates it for our own code elsewhere**: the stack writes it with `Infisical.Secret`. The module that reads it owns the definition, with `filledBy: 'stack'`:

  ```ts
  export const BoardToken = Secret.redacted('BOARD_TOKEN', { description: 'Board API token', filledBy: 'stack' });
  ```

  The stack imports that module (from a root `infra/` file, by relative path) and writes under `Secret.nameOf(BoardToken)`, never the other way round. `secrets:set` refuses such a value: deploy the stack.
- **A stack creates it for someone else's code** (Alchemy's providers in CI, a GitHub Action): the stack writes it with `Infisical.Secret` under the name that reader expects, as `infra/github.run.ts` writes `CLOUDFLARE_API_TOKEN`.

Never add a central secrets file beyond root `secrets.ts`.

## Logging in

On a workstation Alchemy uses the user's profile in `~/.alchemy`, the one credential file allowed. When that login is missing or expired, ask the user to run `bun run secrets:login`, which opens their browser. In CI it uses the platform's OIDC token.
