# Tasks

Tasks marked **[Postgres project]** or **[React project]** happen in that repo's own checkout, never in `.external/`. Tasks marked **[Ethan]** include a deploy, which agents don't run. No task runs `infra:plan`, `infra:deploy` or `infra:destroy`. Package tasks also pass `bunx turbo run lint:check --filter=shoemaker-alchemy` and `bun run test`.

## 1. Proofs

- [ ] 1.1 Prove drizzle-kit 1.0's programmatic push on PGlite and Miniflare's D1 at the pinned rc: statements returned without applying, prompts answerable from code, and a table filter; verify as tests that stay, and revise design.md if a dialect lacks one of the three

## 2. Guard

- [ ] 2.1 Statement classifier, starting from the Postgres project's patterns, with unknown kinds treated as data-losing; verify one test per pattern on both databases, and the empty-table case for required columns
- [ ] 2.2 The push Effect with `unattended`, `attended` and `dry-run` modes, rename hints and the table filter; verify every `schema-push` scenario on PGlite and D1
- [ ] 2.3 `db:push` CLI on `effect/cli`, including `--drop <table>` and `--dry-run`; verify the attended scenarios with scripted answers

## 3. Deploy

- [ ] 3.1 The Alchemy Action, keyed by the schema's DDL hash and the database's identity, ordered before the Workers that bind the database; verify with typecheck and tests that its input changes with the schema and the database, and that a refused statement fails it
- [ ] 3.2 `drizzle/` subpath, optional peers, `versions.ts` pins, the package README and a changeset (patch) with numbered steps for moving a project off its migrations folder; verify a fresh reader can follow them

## 4. Adoption

- [ ] 4.1 **[Postgres project]** Replace its hand-written push guard and deploy script with the package; verify its tests and a dry run against its local database showing no changes
- [ ] 4.2 **[React project]** Move from its migrations folder to the Action, after its last migration is applied; verify its tests on Miniflare
- [ ] 4.3 **[Ethan]** Deploy both and confirm each deploy's push reports nothing to do
