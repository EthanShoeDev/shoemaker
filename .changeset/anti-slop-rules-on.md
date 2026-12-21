---
'shoemaker-oxlint-config': patch
'shoemaker-oxlint-plugins': patch
'shoemaker-oxfmt-config': patch
'shoemaker': patch
'shoemaker-alchemy': patch
'shoemaker-admin': patch
'shoemaker-board': patch
'shoemaker-edgehog': patch
'shoemaker-spanoptic': patch
---

Turn on the anti-slop rules the shared config had off, as anti-slop, Maple
and Kit Langton's Effect lint pack all do:
`require-readable-spacing`, `require-safety-comment-for-type-assertion`,
`no-unknown-parameters`, `no-unknown-returns`, `no-unsafe-dictionary-type`,
`no-shape-in-symbol-names`, `no-known-value-widening` and
`no-array-filter-map`, and `no-conditional-empty-object-spread` (see the
Effect rules changeset). `anti-slop-effect/no-service-constructor-imports`
stays off: `make*` is an ordinary factory prefix.

- `require-readable-spacing` was off as "owned by oxfmt", but oxfmt only keeps
  blank lines; it never adds them. The rule adds them, and its autofix does
  all the work. It stays off for `**/vendor/**`, which keeps upstream's form.
- `shoemaker-oxlint-plugins` refreshes the vendored anti-slop to upstream
  `63dbb09` (2026-11-20). Its spacing rule keeps consecutive single-line
  bindings together and no longer crashes on a `declare module` block.
- Generated code has the blank lines the spacing rule asks for. A new repo's
  seeded API test names its suite after the app (`'api'`, not `'Api'`), so a
  repo with two Effect APIs gets no jscpd clone from them.
- `shoemaker-alchemy/ssh` renames two exported types: `ClientShape` is now
  `Session` and `RunContextShape` is now `RecipeRun`.

To bring an existing repo along:

1. **Update.** Run `bunx shoemaker sync`, then `bun install`, so the repo has
   this version of the shoemaker packages.
2. **Spacing.** Run `bunx turbo run oxlint:fix`, then `bun run oxfmt:fix`.
   The autofix only inserts blank lines; the formatter keeps them.
3. **List the rest.** Run `bunx turbo run lint:check --continue`. Every
   remaining `anti-slop(...)` report is a line to change by hand.
4. **Type assertions** (`require-safety-comment-for-type-assertion`). Remove
   the assertion where a narrowing, a Schema decode or a better type does the
   job. Otherwise write `// SAFETY: <the invariant that makes it hold>` on the
   line above the assertion or its statement. State the real reason; an
   existing comment that already explains the cast can start with `SAFETY:`.
5. **`unknown` and loose records** (`no-unknown-parameters`,
   `no-unknown-returns`, `no-unsafe-dictionary-type`,
   `no-known-value-widening`). Give the value its real type first:
   `Schema.Json` for JSON, the caller's type, a generic, or `satisfies` for a
   table whose keys are known. Where the value really is unchecked input (a
   parsed config file, a dynamic import, a document of any shape), decode it
   with a Schema at the boundary (`Schema.Json` for any JSON) and pass the
   decoded type on; a catch-all takes a generic, and a third-party callback
   the library's own exported type. Write no disable comments.
6. **Names with "shape"** (`no-shape-in-symbol-names`). Rename for the
   domain role, as the repo's service interfaces already are
   (`Context.Service<AccessRules, Access>`), and update every use.
7. **Alchemy SSH types.** Replace `ClientShape` with `Session` and
   `RunContextShape` with `RecipeRun` wherever the repo imports them from
   `shoemaker-alchemy/ssh`.
8. **Check.** Run `bunx turbo run lint:check` and `bunx turbo run test`.
