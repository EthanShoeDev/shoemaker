# Design

## Context

See proposal.md for motivation.

What the Postgres project runs today, by hand (`packages/db`): `db:push` is `drizzle-kit push`, interactive. `db:deploy`, which CI runs, applies its one baseline migration, then calls `pushSchema` from `drizzle-kit/api-postgres` through a Promise client over the same pool. It refuses statements that match a list of data-destroying patterns (several of which drizzle-kit's own warnings miss), and times out when drizzle-kit waits on a rename prompt. `--dry-run` prints the statements.

Elsewhere:

- The React project: Drizzle on D1 with a generated migrations folder.
- bim-as-code: plain SQL files, applied by Alchemy's D1 resource.
- Alchemy's `Drizzle.Schema` (`packages/drizzle/src/Schema.ts`) runs `drizzle-kit generate` at deploy and hands the folder to a database resource. It still writes migration files, and its rename hints are the same idea as here.
- `shoemaker-admin` already runs its own migrations from an Alchemy Action whose input is the migration names and the database's identity, through Alchemy's deploy-time D1 client.

## Goals / Non-Goals

**Goals:** no migration files in a project; no data lost without a person saying yes; one tool for Postgres and D1.

**Non-Goals:** effect-orm push (roadmap: it needs effect-orm's SQLite introspection, which `vendor-effect-orm` does not add). Down migrations or history: the database is whatever the schema says. Generating any of this into new repos (roadmap, "Generators").

## Decisions

### 1. One guard, two ways to run it

The core is an Effect that takes a schema module, a connection, a mode (`unattended`, `attended`, `dry-run`) and rename hints. It asks drizzle-kit's programmatic API for the statements, classifies each one, and applies them or fails. The classifier is ours, started from the Postgres project's list. It decides by the statement and, for a required column, by whether the table has rows, so a gap in drizzle-kit's own warnings can't let a drop through. Two front ends use it: a `db:push` CLI (`effect/cli`) for people, and an Alchemy Action for deploys.

*Alternative.* Alchemy's `Drizzle.Schema` with generated folders: no hand-written SQL, but a folder of generated files that must be committed, and the deploy applies whatever was generated, data loss included.

### 2. The Action runs when the schema changes

The Action's input is a hash of the statements push would run from an empty database (the schema's full DDL) plus the database's identity, so it runs when the schema or the database changes, after a failure, or with `--force`. It runs in the deploy before the Workers that bind the database, ordered by an output it captures, as `shoemaker-admin`'s migrations are. On D1 it uses Alchemy's deploy-time client. On Postgres it takes the URL the stack already resolves.

### 3. Push sees only its own tables

Push passes drizzle-kit a table filter of the schema's own table names. Product tables (`admin_*`, Edgehog's) and an auth library's tables outside the schema are invisible to it. As a result, removing a table from the schema doesn't drop it. Dropping a table is a person's `db:push --drop <table>`, which lists it and asks.

### 4. Renames are hints in code

Hints live beside the schema (`renames: { 'profile.name': 'profile.display_name' }`) and are answered to drizzle-kit's prompts. A hint that no longer matches anything is ignored, so it can be left in place after deploying. An unanswered prompt fails unattended push at once, naming the hint, instead of hanging until a timeout.

### 5. Auth tables are ordinary schema tables

Better Auth's generated Drizzle tables and Yielded's managed Drizzle tables are exported from the project's schema module, so push maintains them like any other. A project that leaves them to the library instead keeps them out of the schema, and decision 3 keeps push away from them.

## Risks / Trade-offs

- [drizzle-kit 1.0's programmatic API is an rc and differs by dialect] → Task 1.1 proves both dialects at the pin; `versions.ts` pins it exactly, and update PRs run the suite.
- [The classifier misses a data-losing statement] → Each pattern has a test on both databases, starting from the Postgres project's list; an unknown statement kind is treated as data-losing.
- [No history to roll back to] → Rollback means deploying the old schema, which push treats as any other change, so a column the new code added is a drop and needs a person. The changeset says so.
- [Projects moving off migration folders] → Their last migration must already be applied; push then takes over from the live database.

## Migration Plan

1. Release `shoemaker-alchemy` with `drizzle/`.
2. The Postgres project replaces `src/util/db-setup.ts` and `scripts/deploy.ts` with the package's push, in its own checkout; its dry run against each stage shows nothing to do.
3. The React project applies its last migration, removes the folder from its D1 resource, and adds the Action.
4. Rollback for either: revert its commit. The database is unchanged by the switch itself.
