# Tasks

Package tasks also pass `bunx turbo run lint:check --filter=<pkg>` and `bun run test`.

## 1. CLI

- [ ] 1.1 Remove `RetiredAppKind` and `foldkitAppOf` from `packages/cli/src/config/load.ts`, and the test that expects them; verify a config with `kind: 'foldkit'` fails decoding with the standard invalid-kind error naming `apps.<n>.kind`, in `packages/cli/test/engine/config.test.ts`
- [ ] 1.2 Drop `foldkit` from adopt's app-shaped dependencies in `packages/cli/src/adopt/infer.ts`, and rewrite the Foldkit fixture in `adopt/infer.test.ts` as a framework shoemaker doesn't generate; verify the adopt tests pass with the app still left out
- [ ] 1.3 Rewrite the kind-change tests in `packages/cli/test/engine/plan.test.ts` to change `tanstack-start` to `effect-ui`; verify each `starter-files` kind-change scenario still has a test
- [ ] 1.4 Drop `foldkit` from the forbidden-package lists in `packages/admin/test/install.test.ts` and `packages/edgehog/test/install.test.ts`; verify both pass

## 2. Docs and planning

- [ ] 2.1 Rewrite the README's Effect UI paragraph without the Foldkit history, and drop `foldkit` from the references list in `AGENTS.md`; verify `grep -ri foldkit README.md AGENTS.md` finds nothing
- [x] 2.2 Rename "the Foldkit project" to "the conversion project" in `openspec/ROADMAP.md`, `add-admin-core`, `add-error-tracking` and `extend-admin-users`, and make its adoption tasks wait for its port to Effect UI (done while writing this change: `add-admin-core` and `add-error-tracking` now end in bim-as-code, and the conversion project's adoption is a roadmap entry); verify `grep -ri foldkit openspec --exclude-dir=archive` matches only upstream descriptions (Maple's stack, the board's vendored app)
- [ ] 2.3 Changeset (patch) saying that a `foldkit` app now fails as an unknown kind, with the numbered porting steps or a link to them; verify a reader on 0.2.x can follow them

## Workflow follow-up

- At archive, edit the Purpose of `openspec/specs/effect-ui-app/spec.md` to drop "and how a repo still on the retired `foldkit` kind is told to move to it".
