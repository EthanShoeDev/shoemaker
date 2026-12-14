# Design

## Context

See proposal.md for motivation, and "Open question: the SQL library" in `openspec/ROADMAP.md` for what effect-orm did in the 0.11 trial.

effect-orm at upstream `7685467` (2026-12-11), version 1.3.1:

- One package: `src/` (about 260 files), `tests/`, `docs/`, `design/`. Built with tsdown, tested with vitest under Bun. No runtime dependencies; `effect ^4.0.6` is its peer. Maintained by two people; the last merge was two days before this was written.
- Dialects: ClickHouse, Postgres, MySQL, SQLite (including D1 through `SqlClient`), Tinybird.
- `docs/sqlite.md`: "`WITHOUT ROWID`, `STRICT`, `AUTOINCREMENT`, partial indexes, foreign keys and `CHECK` constraints are not declared yet." No issue or PR tracks it. The Postgres dialect already declares foreign keys and partial indexes. SQLite rebuilds already read the live catalog's foreign keys, to refuse a rebuild that would fire `ON DELETE`.
- SQLite: `generate` writes drizzle-kit 1.0 folders, which Alchemy's D1 resource applies. There is no SQLite introspection, `apply` or drift check.
- Its default test run uses SQLite and PGlite. ClickHouse and MySQL suites need servers and run from upstream's scripts.

In the D1 projects' SQL: 31 `REFERENCES`, 4 `AUTOINCREMENT`, no `CHECK`, no partial index.

What these projects get from Drizzle, and where effect-orm stands on each:

| From Drizzle | effect-orm today | Here |
| --- | --- | --- |
| Effect query API | its core design | nothing to add |
| SQLite foreign keys, `AUTOINCREMENT` | not declared | this change |
| `push` without migration files | nothing like it; SQLite has `generate` only (no `migrate`, no drift check) | roadmap, "effect-orm push", if the trial goes well |
| `drizzle-kit pull` (existing database to table definitions) | `effect-orm pull` on ClickHouse only | the trial declares its tables by hand, or `external: true` |
| Auth library adapters (Better Auth, Yielded) | none | auth tables stay the library's, declared `external: true` |
| Alchemy integration | its drizzle-kit folders are what Alchemy's D1 resource applies; a drizzle-kit folder can be adopted as a baseline | nothing to add |
| Many databases | Postgres, SQLite/D1, MySQL, ClickHouse | nothing to add |
| Docs, maturity | young, two maintainers; a page per Drizzle and Prisma operation ([coming from Drizzle or Prisma](https://github.com/MapleTechLabs/effect-orm/blob/main/docs/coming-from-drizzle-prisma.md)) | accepted for a trial |

What effect-orm has that Drizzle doesn't, from that page, which is what the trial judges:

- Rows decoded by a Schema derived from each select list; `jsonb(schema)` columns checked on read.
- Typed errors: `DatabaseError` with a reason, and `Db.refineConstraints` turning violations into tagged `UniqueViolation`, `ForeignKeyViolation`, `NotNullViolation`, `CheckViolation`.
- Mistakes that don't compile: a write with no `where`, and a helper marked `Db.requireTransaction` used outside `Db.transaction`.
- Batched lookups (`Db.findById`, `Db.findAllBy` become one `IN`), relational reads with `with` and `_count`, keyset `Db.paginate`.
- Tenant scope: a table's `tenantColumn` makes every query report its scope, and `requireTenantScope` refuses a cross-tenant one.
- `Db.layerTest` with no server, and `Seed.insert` from the column Schemas.
- `effect-orm verify --schema`, a drift check, on Postgres (Drizzle has none).

On D1, `Db.transaction` fails with `TransactionUnsupported` and `Db.batch` is the atomic unit, as with `shoemaker-admin`'s own writes.

## Goals / Non-Goals

**Goals:** a fair trial of effect-orm on SQLite and D1, with the keys real projects use; upstream's work still portable in; a way back to upstream's own package.

**Non-Goals:** replacing Drizzle, or changing any default. `CHECK`, partial indexes, `STRICT` and `WITHOUT ROWID` on SQLite, which nothing uses yet. Push and introspection (roadmap). A shoemaker-flavored API: the package keeps upstream's API.

## Decisions

### 1. Taken at a commit

The whole package is copied at a commit, every dialect included. Whether it then meets oxlint, oxfmt and jscpd like every other package, or keeps upstream's style behind an exemption, is open (Open Questions); decisions 2 and the tasks that copy and update it follow from that answer. Either way the public API stays upstream's: export names, signatures, error tags and the CLI, so code importing `@maple-dev/effect-orm` behaves the same and going back to upstream stays a catalog change (decision 3). Our feature changes are edits to the SQLite define, render, diff and snapshot modules where they must be, and new files beside them where they can be. `UPSTREAM.md` records the commit, maps upstream's file names to ours, lists each difference with its files, and notes which upstream issue or PR would replace it once one exists.

*Alternative.* A separate fork repo: a second place to release from, with its own CI. Here it shares this repo's release, versions and e2e.

### 2. How upstream updates come in depends on decision 1

- **Kept in upstream's style (exempt):** `bun run update:effect-orm [<commit>]` fetches upstream, takes the diff between our tree and the recorded commit, applies it to the new commit with a three-way merge, stops on conflicts for a person to resolve, and updates `UPSTREAM.md`'s commit.
- **Held to the repo's rules:** restyled files no longer match upstream's line for line, so a merge would conflict on nearly every file. An update ports upstream's diff from the recorded commit to the new one, mapping its files to ours through `UPSTREAM.md`'s file map and rewriting each change in the repo's style, by numbered steps in `UPSTREAM.md` a coding agent can follow.

Either way an update is a reviewed change that the package's tests and upstream's default suite must pass, and the weekly version-update workflow doesn't run it.

### 3. Upstream's name in code, ours in the catalog

The package publishes as `shoemaker-effect-orm`. Sync writes the catalog entry `@maple-dev/effect-orm` as an npm alias to it, so imports, docs and examples stay upstream's. Going back to upstream is one catalog change, made by a later sync. The first task proves Bun resolves an aliased catalog entry, in a workspace and from a packed tarball.

*Alternative.* Import `shoemaker-effect-orm` directly: every import changes twice, once now and once on the way back.

### 4. Versioned on its own line

It is released outside the CLI's `fixed` group, as the products are, starting at upstream's version with a prerelease suffix (`1.3.1-shoemaker.0`). Its version says which upstream release it builds on, and `versions.ts` pins it exactly.

### 5. Foreign keys are created with the table

SQLite can't add a constraint to an existing table, so a foreign key is written into `CREATE TABLE`, and changing one rebuilds the table through the existing rebuild path, which already refuses to rebuild a table others reference. The snapshot records foreign keys in drizzle-kit 1.0's shape, so a drizzle-kit folder and ours stay readable by Alchemy.

## Risks / Trade-offs

- [Upstream rewrites the modules we edit] → Replay stops on conflicts, or the port is by hand; differences are kept small and listed, and the tests that cover them are ours, so a bad update fails.
- [Upstream adds SQLite foreign keys in its own shape] → We take theirs and drop ours; the alias means projects change only if the API differs, and `UPSTREAM.md` says what to rewrite.
- [Exempt: about 3 MB of code the repo doesn't lint, against the rule that nothing is exempt] / [Restyled: about 260 files to restyle, and every upstream update ported by hand] → The open question below weighs these.

## Open Questions

- **Exempt or restyled?** The repo's rule is that no code is exempt from lint and format, and the board's exemption was removed. effect-orm differs from the board in that the point is to keep tracking upstream: kept in upstream's style it takes upstream's commits by a mechanical merge; restyled, every update is a hand port. Unsure; decide before task 1.2.
- **Every dialect, or only the ones shoemaker targets?** If restyled, copying only the core with SQLite (D1 included) and Postgres would leave ClickHouse, MySQL and Tinybird, whose suites need servers and which nothing here uses, out of the restyle and of every port. If exempt, keeping all five keeps merges mechanical.

## Migration Plan

1. Publish `shoemaker-effect-orm`; no repo changes until it depends on effect-orm.
2. bim-as-code moves one store's queries to it, with its existing tables declared `external: true`, in its own checkout.
3. Rollback: the repo removes the dependency; nothing else used it.
