# Proposal

## Why

Writing and reviewing SQL migration files is busywork for these projects: the schema in code is the truth, and the database should follow it. `drizzle-kit push` does that, but by itself it prompts, guesses renames, and will drop data if told yes. The Postgres project has already built a guarded version by hand: push locally with prompts, push on deploy with every data-destroying statement refused, and a dry run that prints the statements. This change makes that one shared tool for Postgres and D1, so any project can drop its migrations folder. Drizzle comes first because it works today; effect-orm follows once it can introspect a database (roadmap).

## What Changes

- A guarded push for Drizzle schemas, on Postgres and D1: it diffs the schema module against the live database and applies the statements.
  - **Unattended** (deploy, CI): it applies additive and safe changes and fails, listing the statements, on anything that loses data.
  - **Attended** (`db:push`): it may ask, as `drizzle-kit push` does.
  - **`--dry-run`**: it prints the statements and applies nothing.
- Renames are never guessed. A rename is declared, or the change fails and says which hint it needs.
- Push changes only the tables its schema declares. Tables owned by others (shoemaker products, an auth library's managed tables outside the schema) are never altered or dropped.
- An Alchemy Action in `shoemaker-alchemy` runs it on deploy whenever the schema changes, against a D1 database or a Postgres URL from the stack, before the Workers that need it.
- The Postgres project replaces its hand-written guard with the package's. The React project moves from its migrations folder to push.

Not in this change: effect-orm push (roadmap), and generating the database key, schema or push wiring into new repos (roadmap, "Generators").

## Capabilities

### New Capabilities

- `schema-push`: how a project's database follows its schema in code without migration files, and what push refuses to do without a person.

### Modified Capabilities

None.

## Impact

- **Package**: `shoemaker-alchemy` gains `drizzle/` (the push, its guard, the Action and a `db:push` CLI) with `drizzle-orm` and `drizzle-kit` as optional peers, pinned in `versions.ts` at 1.0 release candidates.
- **Tests**: PGlite and Miniflare's D1 only. No `infra:*` command runs anywhere.
- **Other repos**: the Postgres and React projects, in their own checkouts. Their deploys are Ethan's to run.
