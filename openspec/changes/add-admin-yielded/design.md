# Design

## Context

See proposal.md for motivation, and `add-admin-core`'s design for the ports, package layout and migrations this builds on.

`shoemaker-admin` reaches the auth library through three ports in `src/core/ports.ts`: `AdminSessions` (who a request's headers belong to, with roles and ban, read from the database), `UserDirectory` (list, get, ban, unban, set roles, create, delete, impersonate) and `PasswordLinks`. `/better-auth` implements them over Better Auth's admin plugin and closes its admin endpoints.

Yielded Auth (`@yielded/auth` 0.1.0-beta.50, MIT, under npm's `beta` tag), read in its source and docs on 2026-12-13:

- The application owns subjects (accounts). Storage is managed tables, a mapping onto the app's own table (`Persistence.map`), or custom services. A subject has an active flag and a security revision; bumping the revision invalidates its credentials.
- Sessions can be stateful, stateless or state-assisted. Stateful sessions support listing and revocation.
- Strategies: password (Argon2id by default, scrypt optional), email and phone codes and links, passkeys, TOTP, OAuth with presets (Google among them), and an OAuth/MCP authorization server.
- D1: managed tables through `@yielded/auth-persistence-drizzle/D1` with atomic batches; direct Effect SQL through `@yielded/auth-persistence`.
- There is no admin API, no roles, no ban, and nothing that issues a session for a subject from server code. Impersonation has no counterpart.
- It runs on Effect `^4.1.4`; its own catalog is on 4.1.4 and shoemaker pins 4.2.1.

## Goals / Non-Goals

**Goals:** the same admin over Yielded Auth, proven by the same scenarios; one real project on it; a documented way for other projects to move.

**Non-Goals:** shipping account migrations; generating Yielded wiring (roadmap, "Generators"); agent keys over Yielded (roadmap, "Agents"); moving the admin off Better Auth for projects that stay.

## Decisions

### 1. A second adapter behind the same ports

`/yielded` implements the three ports and imports only `@yielded/*`, `effect` and the package's own core. `/better-auth` and `/yielded` never import each other, which the import-graph test checks. Nothing above the ports changes, so a project's pages, `access.ts` and own endpoints are the same on either library.

*Alternative.* A Yielded plugin that adds admin endpoints to its own router, like Better Auth's: the admin would have two shapes, and the core's access checks would have to be repeated in it.

### 2. The admin keeps its own state

Over Yielded, roles, bans and impersonations live in `admin_`-prefixed tables the package migrates, keyed by subject id: one row per role held, one per ban (reason, expiry), one per impersonation (admin, target, started, session). `AdminSessions` reads them on every request, as it reads Better Auth's columns today. A ban also turns the subject's active flag off and bumps its security revision through Yielded's storage, so every credential ends at once. An unban turns it back on.

The directory's list and get read the project's subject table through the same mapping the project gives Yielded (table, id, email, name, created), so search and paging behave as on Better Auth.

*Alternative.* Columns on the project's account table: every adopting project would carry a schema change the admin owns, and a mapped table it doesn't control.

### 3. Impersonation is a strategy only the admin can use

Yielded issues sessions only through strategies. The adapter installs an `impersonation` strategy whose credential is a single-use proof minted by the admin endpoint, after the core has checked the caller. Redeeming it issues a session for the target whose claims name the admin. A session is refused once its impersonation row is older than an hour or ended, whatever the cookie says. That's checked in `AdminSessions`, which every admin and public check already passes through. Stopping an impersonation ends that session and records the stop, as on Better Auth.

This is the riskiest part, so it is proven first (task 1.1). If Yielded can't issue a session through a custom strategy, the design is revised before anything else is built.

*Alternative.* Writing session rows directly: it would bypass Yielded's issuance rules and break with its storage format.

### 4. Optional operations depend on installed strategies

`invite` and `passwordLink` need the password strategy and its reset links (`Password.resetLink`). `create` goes through `Persistence.Provisioning`, with the email marked verified, as on Better Auth. `delete` needs the project's own account deletion, because the project owns the subject. The adapter takes it as an Effect and ends every session before calling it. `users.operations` reports what is installed, as it does now.

### 5. Moving between libraries is the project's script, guided by steps

Accounts differ by project (mapped tables, extra columns, which strategies are in use), so shoemaker ships no migration. The changeset's numbered steps tell a coding agent to:

1. install Yielded and pin it through sync;
2. map the project's account table;
3. write a one-off script that copies users, verified emails, roles, bans and OAuth links by provider and subject id;
4. run it against a copy of the database;
5. switch the server and the admin's adapter in one commit;
6. remove Better Auth.

The steps also say what doesn't carry over. Sessions are not migrated: everyone signs in again. Better Auth's scrypt parameters differ from Yielded's defaults, so password hashes are carried only if a configured hasher verifies them, and otherwise those users reset. bim-as-code follows the steps first, and the steps are fixed where it stumbles.

## Risks / Trade-offs

- [Yielded is a three-month-old beta with weekly releases] → `pin-auth-families` holds it to one release; the shared suite runs on every update PR once a preset or test uses it.
- [Effect 4.2 vs Yielded's 4.1 catalog] → Proven in task 1.1 at shoemaker's pin; a failure stops the change.
- [Admin tables and Yielded's tables are written without one transaction (D1)] → Same rule as the core: a ban writes the admin row last, so a failure leaves the user disabled but unrecorded, and the request fails loudly.
- [bim-as-code's sign-in changes for every user] → Its migration runs on a copy first; its deploy is Ethan's.

## Migration Plan

1. Publish the `/yielded` entry; projects on Better Auth change nothing.
2. bim-as-code, in its own checkout: follow the changeset's steps, with its own migration script.
3. Ethan deploys bim-as-code and confirms sign-in, roles and the audit log.
4. Rollback: revert bim-as-code's commit. Its Better Auth tables were left in place by the steps, so the old code reads them again.

## References

- [Yielded Auth](https://github.com/yielded-dev/auth) and [docs](https://yielded.dev/auth/): `docs/src/content/docs/guide/storage.mdx` (subjects, mapping), `guide/sessions.mdx`, `reference/adapters.md` (D1, provisioning).
