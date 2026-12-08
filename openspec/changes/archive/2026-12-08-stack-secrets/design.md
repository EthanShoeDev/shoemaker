# Design

## Context

- **Effect v4 (4.2.0).**
  - `ConfigProvider.ConfigProvider` is a `Context.Reference`, and yielding a `Config` reads it.
  - `ConfigProvider.layer(p)` replaces the provider, `layerAdd` composes with it, and `Effect.provideService(ConfigProvider.ConfigProvider, p)` scopes it to one effect.
  - A provider's `load` is effectful and takes no services.
- **Alchemy (2.0.0-beta.88; unchanged in this area through 2026-12-08).**
  - Each `secrets` entry is a layer that reads the configuration assembled so far and provides the merged one.
  - `stackConfigLayer` (`alchemy/Util/ConfigProvider.ts`, `@internal`):
    - folds the entries with `Layer.provide`, each under `Layer.fresh`;
    - appends `Secrets.ProcessEnv()` unless the list names it;
    - pins `ALCHEMY_PROFILE` to `--profile` or the shell.
  - `Stack.build` won't run without state, so there is no public stateless loader.
  - Infisical, Doppler and 1Password download the whole selection once when the layer builds (`listSecretsV4`), then serve it from `ConfigProvider.fromEnv`.
  - `CredentialsConfig` makes a provider's own login variables come from the real environment whatever the list says.
- **`alchemy-shell` (`packages/alchemy/shell/src/load.ts`).**
  - It imports the entrypoint through a wrapped `StackModuleLoader`, so it keeps the module for `secretDefinitions`.
  - It resolves the `secrets` option under a stack spec with no resources and an empty `AuthProviders`.
  - It builds each entry over a pinned empty base, walks each provider into a flat record for env vars and masking, and merges the shell in.
  - `bin.ts` provides `Alchemist.layer()`.
- **`SecretCheck.checkOne`** (`secrets/src/Check.ts`) classifies a raw value against a definition as present, unset, missing, empty or invalid, with the value redacted from the reason.
- **`infra.profile`** is passed today only as `--profile` in generated package scripts (`shellRunner`, `infra:*`). A script run directly has no way to learn it.
- **The first user.** A game client repo's release and macOS signing scripts are Effect programs run through `bun run shell --stage prod --`, and a Windows nightly is to run them too.

## Goals / Non-Goals

**Goals:**
- A stage read inside a program returns exactly what a deploy of that stage reads from its sources, and never a shell value.
- Scripts wire nothing from Alchemy by hand.
- When Alchemy ships a stateless loader, this module can be deleted by changing imports.

**Non-Goals:**
- A key-by-key or TTL-cached provider. Scripts read once, and a stage downloads in one request.
- Masking a script's own output or its subprocesses' output.
- Changing `alchemy-shell`'s flags, precedence or output.

## Decisions

### 1. One provider per stage, and the layer replaces the program's provider

`StackSecrets.layer` is `ConfigProvider.layer(<stage provider>)`, not `layerAdd`. A program under it has exactly one source of configuration: the stage. This is what makes "a prod read can't get dev's value" structural rather than a precedence rule.

*Alternative:* `layerAdd` with the stage as primary, so names the stage lacks fall back to the shell. Rejected: a typo'd or unset name would silently read whatever the developer's shell holds, which is the failure Decision 10 of `infra-secrets-follow-ups` existed to prevent. A script that needs a non-secret shell value (a path, a flag) reads it as a CLI flag or with `Config` outside the layer.

### 2. Fold the entries' layers in order, as Alchemy does, minus the shell

The stage provider is built like `stackConfigLayer`:
- Entries are resolved for the stage.
- Each entry's layer is built with `Layer.fresh` over the configuration assembled so far, so later entries win and each sees what came before.
- `ALCHEMY_PROFILE` is pinned at every step.

Two differences:
- Entries tagged `alchemy/SecretProvider::ProcessEnv` are dropped.
- No trailing `ProcessEnv()` is appended.

The base is a provider that holds only the pinned profile.

*Alternatives:*
- **Import `stackConfigLayer`.** It is `@internal`, it always ends in the shell, and it reads the profile from `process.env` and `StackConfigOverrides`. Patching around all three is more fragile than the 30 lines it does.
- **Build each entry over an empty base and combine with `ConfigProvider.orElse`.** An entry may read or pass through the assembled configuration. The generated `infisicalGuard` returns the provider it was given, and a bare layer entry may replace it. Folding the layers keeps those semantics exactly as a deploy has them. `orElse` would not.
- **Reuse the runner's flattening.** It turns each provider into `KEY=VALUE` records, which only env vars and masking need. Keeping the provider avoids a second representation, and lets a provider answer nested or non-flat lookups the way it does at deploy.

### 3. Share the loading setup with the runner, not the fold

`stack-secrets/src/Load.ts` holds what both need:
- `STAGE_NAME_PATTERN` and stage validation;
- importing the entrypoint while keeping its module, so the stack, `secretDefinitions` and `alchemyProfile` come from one evaluation;
- the pinned base provider;
- the services an entry builds against (`secretsServices`);
- resolving the `secrets` option.

`shell/src/load.ts` imports these and keeps its own per-entry walk, shell merge, `--only` and masking inputs. The runner's behavior doesn't change.

*Alternative:* move the runner onto the new fold and flatten its result. Rejected for now. `orElse`-style folds can't list keys (`load([])` answers from the first provider with a root), and the runner needs `loaded` apart from the shell. That is a behavior change for its own change.

### 4. The module provides Alchemy's services itself

`layer` and `loader` provide `Alchemist.layer()` internally, plus the same stack spec and empty `AuthProviders` the runner uses. They expose only `ConfigProvider` (layer) or the `StackSecrets` service (loader). Alchemy's own `ConfigProvider.fromEnv()` inside `Alchemist.layer()` stays internal and never reaches the program.

A script is then:

```ts
import { StackSecrets } from 'shoemaker-alchemy/stack-secrets';
import { MacSigningP12, PackageRegistryToken } from '../secrets.ts';

const program = Effect.gen(function* () {
  const token = yield* PackageRegistryToken;
  // ...build, sign, publish
}).pipe(
  Effect.provide(
    StackSecrets.layer({ stage: 'prod', require: [MacSigningP12, PackageRegistryToken] }),
  ),
);

BunRuntime.runMain(program);
```

Two stages:

```ts
Effect.gen(function* () {
  const from = yield* DatabaseUrl.pipe(StackSecrets.at('prod'));
  const to = yield* DatabaseUrl.pipe(StackSecrets.at('staging'));
}).pipe(Effect.provide(StackSecrets.loader()));
```

### 5. The loader memoizes the entrypoint and each stage within its scope

`loader` is a scoped layer. It holds:
- the imported entrypoint (evaluated once, on first use);
- a per-stage memo: a map of stage to a deferred provider, under a `SynchronizedRef`, so concurrent first reads of one stage share one load.

Each stage's entry layers are built in the loader's scope, so anything a provider acquires is released when the program ends. `layer({ stage })` is the loader plus one `at` lookup turned into a `ConfigProvider` layer.

*Alternative:* `Cache` with an infinite TTL. It would also cache a failed load. With the map, a failed load is removed, so a retry within one program loads again.

### 6. `require` checks with `SecretCheck`, because `Config.all` stops at the first failure

Tested on effect 4.2.0:
- `Config.all({ a, b })` with both missing fails with A's error only.
- `Effect.validate` collects both, but as raw `ConfigError`s with no description and with schema messages that a custom schema could fill with the value.

So `require` reads each definition's raw value from the stage provider (`load([name])`). It classifies it with `SecretCheck.checkOne`, and fails with one tagged, user-facing `MissingSecretsError` listing every failing definition: name, status, description, redacted reason.
- It ignores a definition's `stages`: listing a definition in `require` is the program's own statement that it needs it.
- `optional` definitions pass when absent.

*Alternative:* document a pattern instead of an option. Rejected because no pattern reports all failures with descriptions and without risking a value.

### 7. The profile comes from the entrypoint, and the generated stack exports it

The resolution order is `profile` option, then the entrypoint's `alchemyProfile` export, then `$ALCHEMY_PROFILE`, then Alchemy's default.
- **Config before the shell.** This matches the generated package scripts, where a `--profile` baked from `infra.profile` beats the shell.
- **Where the value comes from.** The owned `infra/infisical.ts` always exports `alchemyProfile: string | undefined`. The seed `alchemy.run.ts` re-exports it under the same name (no alias), so a later `infra.profile` change reaches the seed through the owned file.

*Alternatives:*
- **Read `shoemaker.config.ts`.** That ties a runtime library to the generator's config format.
- **Import `infra/infisical.ts` by a fixed path.** That's a magic path beside `--config`.
- **Rely on `$ALCHEMY_PROFILE`.** A profiled repo would silently log in with `default` when a script runs directly.
- **Put the profile on `Secret.all`.** The profile isn't a property of the definitions.

### 8. The stage is required

There's no `$ALCHEMY_STAGE` or `dev_$USER` default. A stage written in code (or passed as a script's own `--stage` flag) is the point of the module. Stage names are validated with Alchemy's pattern before the entrypoint is imported.

### 9. Placement and upstream

- **Placement.**
  - New subpath `shoemaker-alchemy/stack-secrets`.
  - `shoemaker-alchemy/secrets` stays `effect`-only for Workers.
  - `shell` stays the CLI.
- **`stack-secrets/UPSTREAM.md`.**
  - It states what would replace this module: a public, stateless "stack entrypoint + stage → `ConfigProvider` layer".
  - No upstream issue is filed. The module is kept until Alchemy ships that API on its own.
- **`--only ALIAS=stage:NAME`** from `infra-secrets-follow-ups` Decision 10 is dropped. A command that needs two stages becomes an Effect script.

## Risks / Trade-offs

- **[Importing the entrypoint evaluates the whole stack module graph, which takes time and runs top-level code]** → It's the same cost the runner pays today. The entrypoint is evaluated once per loader.
- **[Deep imports of Alchemy internals]** These are `alchemy/Secrets/Provider`'s `resolveSecretsOption` and `alchemy/Alchemist/Entrypoint`'s `StackModuleLoader`, which the runner already uses. They may move between betas → Alchemy is held to one release, and the module's tests run against the catalog's Alchemy, so a move fails `bun run test`.
- **[No output masking in-process]** → Values stay `Redacted` until code unwraps one. A value handed to a subprocess goes only into that command's environment. The README says so. The runner remains for commands whose output must be masked.
- **[Two Effect copies]** A host with a different `effect` than shoemaker-alchemy's would get layers from another instance → `effect` is a peer dependency, and sync holds every repo to one version.
- **[Windows]** In-process loading spawns nothing, and `Alchemist.layer()` platform services run on Bun for Windows, but this isn't proven here → The game client's Windows nightly is the first proof. The README documents Windows only once it passes.
- **[A stage's values change mid-run]** A long-running program doesn't see rotations → Out of scope (Non-Goals). Scripts are short.

## Migration Plan

Patch changesets for `shoemaker` and `shoemaker-alchemy`. `alchemy.run.ts` is a seed, so the `shoemaker` changeset carries numbered agent steps:

1. Update the shoemaker packages, run `bun install`, then `bun run shoemaker:sync`. The owned `infra/infisical.ts` gains `alchemyProfile`.
2. In `alchemy.run.ts`, add `export { alchemyProfile } from './infra/infisical.ts';`.
3. Move each Effect script that a package script wraps in `bun run shell --stage <stage> --`:
   1. Provide `StackSecrets.layer({ stage: '<stage>', require: [...] })`, listing the definitions it reads.
   2. Change the package script to run it directly with `bun`.
   3. Leave commands outside Effect on the runner.
4. A CI job that ran such a script under `alchemy-shell` runs it directly, with the same login variables (`INFISICAL_IDENTITY_ID` and OIDC, or `INFISICAL_TOKEN`).
5. Prove it by running the script with one required value temporarily renamed in a dev stage, or by checking that its first log line appears only after the load. Then run `bun run secrets:check --stage <stage>`.

Rollback: remove the layer and restore the `bun run shell --stage <stage> --` prefix.
