# `infisical/`: ahead of `@alchemy.run/infisical`

Upstream issue: [alchemy-run/alchemy#2206](https://github.com/alchemy-run/alchemy/issues/2206),
"feat(Infisical): add Project, Environment and KmsKey resources" (open,
`backlog`, no pull request). This folder has the first of the three,
`Infisical.Project`.

Written against Alchemy `main` at `970583f` (the commit this repo pins,
`alchemyCommit` in `packages/cli/src/versions.ts`), after
`packages/infisical/src/ProjectIdentity.ts` and `Secret.ts` there, over the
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

## Where it differs from what upstream would ship

- `Providers.ts` is its own collection, keyed `shoemaker-alchemy/Infisical`,
  holding only `Project` and logging in through `@alchemy.run/infisical`'s
  `AuthProvider` and `Credentials`. Upstream would add `Project` to its
  `Infisical` collection; under one key, the two would shadow each other.
- No `Contributions.ts`: the host's `@alchemy.run/infisical` contributes the
  Infisical login to the alchemy CLI.
- `slug` is required. Upstream defaults names to a physical name
  (`createPhysicalName`); Infisical's slug rules weren't checked, and a slug
  declared up front is what lets a stack read the project before it exists.

## Deleted when

`@alchemy.run/infisical` exports `Infisical.Project`. Compare its props and
attributes with these, change each import of `shoemaker-alchemy/infisical` to
`@alchemy.run/infisical`, drop this package's `providers()` from the stack
(upstream's includes the resource), and delete this folder. The resource type
is the same, `Infisical.Project`, so state recorded under this provider is
read by upstream's.
