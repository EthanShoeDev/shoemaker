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
upstream's `packages/infisical/src/`, once brought to upstream's style (below).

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

- `providers.ts` is its own collection, keyed `shoemaker-alchemy/Infisical`,
  holding only `Project` and `Folder` and logging in through `@alchemy.run/infisical`'s
  `AuthProvider` and `Credentials`. Upstream would add both to its
  `Infisical` collection; under one key, the two would shadow each other.
- `contributions.ts` adds only the browser login (below): the host's
  `@alchemy.run/infisical` contributes the Infisical provider itself.
- `slug` is required. Upstream defaults names to a physical name
  (`createPhysicalName`); Infisical's slug rules weren't checked, and a slug
  declared up front is what lets a stack read the project before it exists.

## Porting back to a pull request

`Project` and `Folder` meet this repo's oxlint, oxfmt and jscpd here. A port
into an upstream pull request undoes these:

1. Rename files to upstream's PascalCase: `project.ts` → `Project.ts`,
   `folder.ts` → `Folder.ts`, `providers.ts` → `Providers.ts`. Fix the
   relative imports.
2. Native methods where this repo asks for `effect/Array` and `effect/String`
   (`.every`, `.find`, `.endsWith`; `Arr.findFirst` and its `Option` become
   `.find`).
3. Drop the `lazy-effect` disables on `ProjectProvider`, `FolderProvider` and
   `providers()` (the rule is off upstream).
4. Format with upstream's `.oxfmtrc.json` (double quotes, width 100, sorted
   imports) and run its `oxlint` with `typeAware`.

`store.ts` (`InfisicalStore`) stays here: it is shoemaker's own.

## Deleted when

`@alchemy.run/infisical` exports `Infisical.Project` and `Infisical.Folder`
(each can move on its own). Compare their props and attributes with these, change each import of `shoemaker-alchemy/infisical` to
`@alchemy.run/infisical`, drop this package's `providers()` from the stack
(upstream's includes the resource), and delete this folder. The resource types
are the same, `Infisical.Project` and `Infisical.Folder`, so state recorded
under this provider is read by upstream's.

## Browser login

`browser-login.ts` is the login the Infisical CLI runs: the instance's
`/login?callback_port=<port>` page POSTs `{ email, JTWToken }` to that port on
127.0.0.1. Upstream has no browser login or issue for one. `packages/e2b` there
has the closest precedent (`src/internal/Login.ts`).

`auth-provider.ts` puts it in upstream's `Infisical` provider, stored as
upstream's own `access-token` method, so upstream's code reads it unchanged. It
replaces the registry's `Infisical` entry with an accessor that wraps whatever
is assigned, because a stack's `Infisical.providers()` registers upstream's
provider again after the installed packages have contributed theirs. In
upstream it would be a third method in `AuthProvider.ts`, with no wrapper.

Deleted when upstream's provider offers a browser login: `auth-provider.ts`,
`contributions.ts` and its entries in `package.json` and `tsdown.config.ts`.
`alchemy-shell login` then configures upstream's method instead.

## `InfisicalStore` (shoemaker's own)

`store.ts` is not a resource and has no upstream counterpart: it is where
`alchemy-shell set` writes a value a person holds. It logs in exactly as
upstream's `Infisical.Secrets` does (`resolveProviderConfig("Infisical")` with
`InfisicalAuth` under `CredentialsConfig`), and writes shared secrets with
distilled's `getSecretByNameV4`, `createSecretV4` and `updateSecretV4`. It
adds no Alchemy tags, so upstream's `Infisical.Secret` treats such a row as one
the stack didn't make, which it isn't.
