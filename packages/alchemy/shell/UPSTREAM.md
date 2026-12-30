# `shell/`: `alchemy-shell` (shoemaker's own)

Status: **shoemaker's own** (no upstream issue filed). Written in Alchemy's style
against Alchemy `2.0.0-beta.88`, so an upstream `alchemy shell` command can
replace it with a one-line change in shoemaker's `withSecrets` helper.

## How `@alchemy.run/infisical` resolves credentials

In `@alchemy.run/infisical`'s `SecretsProvider.ts`:

1. `Infisical.Secrets(options)` returns a `SecretsLayer` built with
   `ConfigProvider.layerAdd(..., { asPrimary: true })`.
2. Inside the layer, `resolveCredentials` calls
   `resolveProviderConfig("Infisical").pipe(Effect.provide(InfisicalAuth))`
   under `CredentialsConfig`.
3. `InfisicalAuth` (`AuthProviderLayer`) registers the `Infisical` auth provider
   into the ambient `AuthProviders` registry (`alchemy/Auth/Registry`), capturing
   `FileSystem`, `Path`, `SecureRandom`, and `HttpClient` from the context.
4. `resolveProviderConfig` reads `INFISICAL_TOKEN` / `INFISICAL_IDENTITY_ID`
   from the process environment when present, or loads the stored universal-auth
   machine identity from `ProfileStore` (selected via `ALCHEMY_PROFILE`) and
   mints a short-lived access token.

Because `Infisical.Secrets` provides `InfisicalAuth` itself, the runner only
needs an empty ambient `AuthProviders` map (`Layer.succeed(AuthProviders, {})`)
alongside `Alchemist.layer()`, `Stage`, and `Stack`. Neither the stack's
`providers` layer nor its `state` store is ever built.

## Where it differs from a deploy

Each `secrets` entry is built over an empty base provider, not over the
configuration the earlier entries assembled (as `stackConfigLayer` chains
them), because Effect's `ConfigProvider.orElse` can't list the keys of a
folded provider. An entry that reads or adjusts what an earlier entry loaded
behaves differently here than in a deploy. None of shoemaker's stacks have one.

## Internal Alchemy modules imported

| Import | Why |
| --- | --- |
| `alchemy/Alchemist` | Public programmatic runtime (`layer`, `importStack`, `DEFAULT_ENTRYPOINT`) supplying `AlchemyContext`, `ProfileStore`, `CredentialsStore`, `HttpClient`, `Interaction`, and `PlatformServices`. |
| `alchemy/Alchemist/Entrypoint` | `resolveStackEntrypoint` for missing-entrypoint errors naming `--config`. |
| `alchemy/Secrets/Provider` | `resolveSecretsOption` and `SecretsEntry` to evaluate `({ stage }) => ...` callbacks identically to `Stack.build`. |
| `alchemy/Util/Redaction` | `redactStream` to mask loaded values in the command's piped output. |
| `alchemy/UserFacingError` | `UserFacingError` symbol so secret-provider failures print their clean user message instead of a stack trace. |

## Deleted when

Upstream Alchemy ships a command that runs an arbitrary local command with a
stack's resolved `secrets` (e.g. `alchemy shell --stage <stage> -- <command>`).
Update `withSecrets` and the root `shell` script in `packages/cli` to emit the
upstream command, remove the `alchemy-shell` bin and `./shell` export from
`packages/alchemy/package.json`, and delete this folder.
