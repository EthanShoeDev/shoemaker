# Tasks

Tasks marked **[bim-as-code]** happen in its own checkout, never in `.external/`. Tasks marked **[Ethan]** include a deploy or publish, which agents don't run. Package tasks also pass `bunx turbo run lint:check --filter=shoemaker-admin` and `bun run test`.

## 1. Proofs

- [ ] 1.1 At shoemaker's Effect pin, prove that Yielded Auth issues a session through a custom strategy from a server-minted single-use proof, with claims naming the admin, and that bumping a subject's revision ends its sessions; verify as tests that stay, on SQLite and a D1-like client, and revise design.md before going on if either fails
- [ ] 1.2 Prove the directory can list, search and page a mapped subject table through Yielded's mapping; verify paging across equal creation times

## 2. Adapter

- [ ] 2.1 Turn the Better Auth scenario tests into one suite parameterized by adapter; verify it still passes on `/better-auth` alone
- [ ] 2.2 Admin tables and their migrations (roles, bans, impersonations) through the existing runner; verify the interrupted-migration and two-products-in-one-database cases
- [ ] 2.3 `/yielded` `AdminSessions` and `UserDirectory`: list, get, ban, unban, set roles, impersonate and stop; verify the shared suite on `/yielded`, plus the `admin-auth-libraries` scenarios for bans and the hour limit
- [ ] 2.4 Optional operations: invite and password links over the password strategy, delete over the project's own deletion; verify `users.operations` reports only what is installed, and no link reaches a response, log or audit entry
- [ ] 2.5 `/yielded` subpath, optional peers and the import-graph rule that `/yielded` and `/better-auth` never import each other; verify the install test pulls neither library for the root entry

## 3. Documentation

- [ ] 3.1 Package README section for Yielded, and a changeset (patch) with numbered steps for moving a project between libraries, as design decision 5 lists; verify a fresh reader can follow them without this repo's source

## 4. Adoption

- [ ] 4.1 **[bim-as-code]** Follow the changeset's steps, including its own account migration script run against a copy of its database; verify its tests, with the admin pages unchanged
- [ ] 4.2 Fix the steps where 4.1 needed something they didn't say; verify the changeset matches what was done
- [ ] 4.3 **[Ethan]** Publish, deploy bim-as-code, and confirm sign-in, roles, an impersonation and the audit log
