# `stack-secrets/`: in-process stage reads (shoemaker's own)

Status: **shoemaker's own**. No upstream issue is filed. Written in Alchemy's
style against Alchemy `2.0.0-beta.88`.

## What upstream lacks

A stack's `secrets` list becomes one `ConfigProvider` only inside
`Stack.build`, through `stackConfigLayer` (`alchemy/Util/ConfigProvider.ts`,
`@internal`), and `Stack.build` won't run without state. Nothing public turns
a stack entrypoint and a stage into that stage's configuration. Alchemy's CLI
has no `shell` or `exec` either: its `secrets` exist to feed a deploy.

## How it is built

- `load.ts` holds what `alchemy-shell` shares: stage validation, importing the
  entrypoint while keeping its module (for `secretDefinitions` and
  `alchemyProfile`), the pinned profile and the services an entry builds
  against.
- `stack-secrets.ts` folds the entries' layers as `stackConfigLayer` does:
  `Layer.fresh`, each over the configuration assembled before it, with
  `ALCHEMY_PROFILE` pinned at every step. It differs on purpose in two ways:
  `Secrets.ProcessEnv` entries are dropped and no shell entry is appended,
  and the profile comes from the `profile` option, the entrypoint's
  `alchemyProfile`, then `$ALCHEMY_PROFILE`.

## Internal Alchemy modules imported

| Import | Why |
| --- | --- |
| `alchemy/Alchemist` | `layer`, `importStack` and `DEFAULT_ENTRYPOINT`: the services a `secrets` entry builds against. |
| `alchemy/Alchemist/Entrypoint` | `StackModuleLoader`, to keep the entrypoint's module beside the stack. |
| `alchemy/Secrets/Provider` | `resolveSecretsOption`, to evaluate `({ stage }) => ...` as `Stack.build` does. |
| `alchemy/UserFacingError` | Errors print their message, not a stack trace. |

## Deleted when

Alchemy ships a public, stateless "stack entrypoint and stage → `ConfigProvider`
layer". Hosts then provide upstream's layer where they provide
`StackSecrets.layer`, and `at` becomes `Effect.provide` of upstream's layer
per stage.
