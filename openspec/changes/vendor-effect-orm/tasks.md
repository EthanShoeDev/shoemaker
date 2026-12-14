# Tasks

Tasks marked **[bim-as-code]** happen in its own checkout, never in `.external/`. Tasks marked **[Ethan]** include a publish or deploy, which agents don't run. Package tasks also pass `bunx turbo run lint:check --filter=shoemaker-effect-orm` and `bun run test`.

## 1. Package

- [ ] 1.1 Prove that Bun resolves a catalog entry `"@maple-dev/effect-orm": "npm:<name>@<version>"` in a workspace and from a packed tarball; verify as a test in the e2e run, and revise design decision 3 if it fails
- [ ] 1.2 Settle design.md's open questions (exempt or restyled; which dialects), then copy effect-orm at `7685467` into `packages/effect-orm` accordingly, with `UPSTREAM.md` (commit, differences, and a file map if restyled) and `THIRD_PARTY_NOTICES`; verify `lint:check` passes, upstream's default suite passes under `bun run test` at this repo's Effect pin, and the package exports the same names as upstream's at `7685467`
- [ ] 1.3 Name, version (`1.3.1-shoemaker.0`), its own changesets line, and the `versions.ts` pin; verify `bunx changeset status` with an effect-orm patch bumps no other package
- [ ] 1.4 The update path decision 2 gives for the answer to 1.2: `bun run update:effect-orm` (exempt), verified against two recorded upstream commits, one that applies cleanly and one that conflicts; or numbered port steps in `UPSTREAM.md` (restyled), verified by following them in a scratch copy for an upstream commit that touches the package

## 2. SQLite keys

- [ ] 2.1 Foreign keys on SQLite columns and tables, emitted in `CREATE TABLE`; verify the `effect-orm` foreign-key scenarios on SQLite and Miniflare's D1, with the typed error
- [ ] 2.2 Rebuild on a foreign-key change; verify rows survive and a referenced table still refuses
- [ ] 2.3 `AUTOINCREMENT` integer keys; verify the scenario on SQLite and D1
- [ ] 2.4 Read foreign keys and `AUTOINCREMENT` from drizzle-kit snapshots in baselines; verify with a folder drizzle-kit 1.0 generated from tables that use both
- [ ] 2.5 Record each difference in `UPSTREAM.md` and update `docs/sqlite.md`'s list of what isn't declared; verify the doc checks upstream runs pass

## 3. Sync

- [ ] 3.1 Write the alias into the root catalog of a repo that depends on `@maple-dev/effect-orm`; verify the `effect-orm` sync scenario and an e2e preset that imports it
- [ ] 3.2 README section and changeset (patch); verify the README says how a repo starts using it and how it would go back to upstream

## 4. Adoption

- [ ] 4.1 **[Ethan]** Publish `shoemaker-effect-orm` once by hand, as `scripts/release.ts` describes
- [ ] 4.2 **[bim-as-code]** Move one read-mostly store's queries to effect-orm over its existing tables (`external: true`); verify its tests, and record the Worker's size before and after
- [ ] 4.3 Write up the trial in `openspec/ROADMAP.md` against design.md's two lists (what Drizzle gives, what effect-orm adds), with what was missing, so keeping or dropping effect-orm is decided from it; verify the roadmap entry "effect-orm push" says go or stop
