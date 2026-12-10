---
'shoemaker-oxlint-config': patch
---

`effecttsgo/experimental-api-usage` is off in every repo, not only with
`effectUi`: newer Effect APIs (`Glob`, `TextDiff`, `Xml`) are used on purpose,
and Effect is pinned exactly, so they only change when the repo upgrades.

Existing repos, in order:

1. Bump the shoemaker packages to this release, run `bun install`, then
   `bun run shoemaker:sync`.
2. Delete every `oxlint-disable` comment for
   `effecttsgo/experimental-api-usage`; each is now reported as an unused
   directive. Where a comment names other rules too, remove only this one.
3. Delete any `'effecttsgo/experimental-api-usage': 'off'` in
   `oxlint.config.ts`; it is redundant.
