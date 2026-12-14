# Proposal

## Why

Drizzle stays the default ORM: it has a native Effect query API, adapters in Better Auth, Yielded Auth and Alchemy, most databases, `drizzle-kit push`, and mature docs. One thing it can't do is define tables as Effect Schemas. [effect-orm](https://github.com/MapleTechLabs/effect-orm) (`@maple-dev/effect-orm`, MIT, 1.3.1) does: column types are Schemas, rows are decoded, errors are typed, and it runs on any `SqlClient`. That is worth trying in a real project.

A fair trial needs what those projects get from Drizzle, and effect-orm lacks some of it. The first gap blocks any trial on D1: it can't declare foreign keys or `AUTOINCREMENT` on SQLite, and the D1 projects use 31 and 4. Nobody tracks that upstream. Rather than wait, shoemaker builds what's missing in a package of its own, with upstream's API and behavior, so upstream's work can still be ported in. Later gaps (push, auth adapters) are closed only if the trial makes effect-orm worth keeping.

## What Changes

- New package `packages/effect-orm`, published as `shoemaker-effect-orm`: effect-orm taken at an upstream commit, with its public API (exports, signatures, error tags, CLI) kept upstream's and `UPSTREAM.md` listing the commit and every difference. Undecided: whether it is held to this repo's lint and formatting like every other package, or kept in upstream's style behind an exemption so it keeps tracking upstream mechanically (design.md, Open Questions).
- SQLite tables declare foreign keys (column and table level, with `ON DELETE`/`ON UPDATE`) and `AUTOINCREMENT` integer keys. `effect-orm generate` emits them, rebuilds a table when its foreign keys change, and reads them from a drizzle-kit snapshot when adopting a folder.
- Projects import it by upstream's name. Sync writes `"@maple-dev/effect-orm": "npm:shoemaker-effect-orm@<version>"` into the root catalog of a repo that depends on effect-orm, so code keeps importing `@maple-dev/effect-orm` and returning to upstream is a catalog change.
- A newer upstream commit comes in as a reviewed change. How depends on the open question: kept in upstream's style, `bun run update:effect-orm` replays our differences onto it; restyled, it is ported by hand from `UPSTREAM.md`'s numbered steps.
- effect-orm becomes an option beside Drizzle, not a replacement for it. No project is moved off Drizzle, and no default changes.

Changes stay in this repo for now; whether they go upstream is decided later.

Not in this change: SQLite introspection and `push` for effect-orm (roadmap, after `add-schema-push`), and the generated database key (roadmap, "Generators").

## Capabilities

### New Capabilities

- `effect-orm`: what shoemaker's effect-orm adds to upstream on SQLite, and how repos receive it under upstream's name.

### Modified Capabilities

None.

## Impact

- **New package**: `packages/effect-orm`, about 260 upstream source files, released on its own line outside the CLI's `fixed` group. `effect` is its only peer.
- **CLI**: `versions.ts` pins it; the root catalog generator writes the alias for repos that use it.
- **Tests**: upstream's default suite (SQLite and PGlite) runs in `bun run test`; its ClickHouse and MySQL suites stay behind upstream's own scripts.
- **Other repos**: bim-as-code moves one store's queries to it, in its own checkout.
