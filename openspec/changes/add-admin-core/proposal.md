# Proposal

## Why

Every project needs an admin panel. Today the admin is copied from project to project, where copies drift apart, and what drifts is the checks. A shared core keeps access, audit and user operations identical everywhere, and is the base that error tracking and feature flags mount on.

First of the changes in `openspec/ROADMAP.md`.

## What Changes

- A new `shoemaker-admin` package, without UI, holds what must be the same everywhere: who is calling and from where, permissions, impersonation limits, the audit log, and listing, viewing, banning and impersonating users.
- A way for a product to ship its own API and tables and mount in a host under any prefix. The users and audit APIs are the first two products.
- A wrapper that closes Better Auth's `/api/auth/admin/*` endpoints, except stopping an impersonation.
- bim-as-code, an Effect UI site on Better Auth and D1, adopts it: its admin, roles and audit log run on the package.
- Better Auth sits behind ports, so another auth library can implement them without changing anything above (`add-admin-yielded`).

Not in this change: roles, invites, password links and deleting users, and adoption by the React project (`extend-admin-users`); a Yielded Auth adapter (`add-admin-yielded`); adoption by the conversion project, which first ports its admin to Effect UI; shared pages, generators, agent keys (roadmap).

## Capabilities

### New Capabilities

- `admin-access`: who may use an admin endpoint: sessions, origins, permissions, impersonation limits, closed auth endpoints, and granting the first admins.
- `admin-audit-log`: what every admin action records, and reading it back.
- `admin-user-management`: the user operations every project gets.
- `product-composition`: how a product mounts in a project: prefix, auth, permissions, tables, description, and storage choice.

### Modified Capabilities

None: `openspec/specs` is empty.

## Impact

- **New package**: `packages/admin`, in a changesets `fixed` group of its own, so a product patch does not bump the CLI. The name was free on npm on 2026-11-25.
- **CLI**: untouched. Its `shoemakerFamily` list and `shoemaker-versions` check do not cover products.
- **New pins**: the Better Auth family, `@alchemy.run/better-auth`, `@effect/sql-d1`, `@effect/sql-pg`, `@effect/sql-pglite`, a SQLite driver. Postgres joins the dev shell and CI, for tests that need two connections.
- **Other repos**: their changes happen in their own checkouts; `.external/` stays read-only. Their deploys are Ethan's to run.
- **Docs**: README gains a products section.
