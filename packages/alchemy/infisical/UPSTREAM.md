# `infisical/`: ahead of `@alchemy.run/infisical`

Upstream issue: [alchemy-run/alchemy#2206](https://github.com/alchemy-run/alchemy/issues/2206),
"feat(Infisical): add Project, Environment and KmsKey resources" (open,
`backlog`, no pull request). This folder has the first of the three,
`Infisical.Project`, and `Infisical.Folder` from the issue's later slices
("Later: `Folder`, `Secret`, and machine identity plus project
membership").

Written against Alchemy `main` at `970583f` (released in `2.0.0-beta.88`,
which `packages/cli/src/versions.ts` pins), after
`packages/infisical/src/ProjectIdentity.ts` and `Secret.ts` there (whose
`path` doc says "The folder must already exist"), over the
`@distilled.cloud/infisical` build that commit publishes. `src/` would sit in
upstream's `packages/infisical/src/` as it is.

## The issue's questions, as answered here

- **Delete protection.** A prop, `deleteProtection`, off by default as in
  Infisical. Removal stays the engine's (`RemovalPolicy`).
- **Default environments.** `defaultEnvironments`, on by default as in
  Infisical, read only at create. An `Infisical.Environment` would need it off,
  or adopt the defaults.
- **Type.** `type`, `secret-manager` by default. Changing it replaces the
  project, since Infisical scopes each API to one type.
- **Delete.** A soft delete: Infisical hides the project and deletes it after
  the organization's grace period.

## Folder

- **Props.** Infisical's own: `name`, and `path` for the folder it sits in
  (`/` by default), as in Infisical's API and `Infisical.Secret`'s `path`.
  `secretPath` is the folder's own path, for a secret's `path`, so the engine
  orders the secret after the folder.
- **Changes.** A new name renames in place (Infisical's `PATCH`), so what is
  in the folder stays; project, environment or path replace it.
- **Ownership.** Folders carry no metadata, so, as for `Project`, one found
  at the path is the stack's only when it is the generation being replaced
  (`unownedUnlessPrevious`).
- **API.** The v2 folder endpoints (`createSecretFolder` and the rest), which
  take `projectId` where v1 takes the deprecated `workspaceId`.

## Where it differs from what upstream would ship

- `Providers.ts` is its own collection, keyed `shoemaker-alchemy/Infisical`,
  holding only `Project` and `Folder` and logging in through `@alchemy.run/infisical`'s
  `AuthProvider` and `Credentials`. Upstream would add both to its
  `Infisical` collection; under one key, the two would shadow each other.
- No `Contributions.ts`: the host's `@alchemy.run/infisical` contributes the
  Infisical login to the alchemy CLI.
- `slug` is required. Upstream defaults names to a physical name
  (`createPhysicalName`); Infisical's slug rules weren't checked, and a slug
  declared up front is what lets a stack read the project before it exists.

## Deleted when

`@alchemy.run/infisical` exports `Infisical.Project` and `Infisical.Folder`
(each can move on its own). Compare their props and attributes with these, change each import of `shoemaker-alchemy/infisical` to
`@alchemy.run/infisical`, drop this package's `providers()` from the stack
(upstream's includes the resource), and delete this folder. The resource types
are the same, `Infisical.Project` and `Infisical.Folder`, so state recorded
under this provider is read by upstream's.

## `InfisicalStore` (shoemaker's own)

`Store.ts` is not a resource and has no upstream counterpart: it is where
`alchemy-shell set` writes a value a person holds. It logs in exactly as
upstream's `Infisical.Secrets` does (`resolveProviderConfig("Infisical")` with
`InfisicalAuth` under `CredentialsConfig`), and writes shared secrets with
distilled's `getSecretByNameV4`, `createSecretV4` and `updateSecretV4`. It
adds no Alchemy tags, so upstream's `Infisical.Secret` treats such a row as one
the stack didn't make, which it isn't.
