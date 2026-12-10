---
'shoemaker': patch
'shoemaker-oxlint-config': patch
'shoemaker-oxlint-plugins': patch
---

A new lint rule, `indirection/no-needless-indirection`, reports a name that
only stands in for code used in one place. The reader has to jump to it, and
Effect's own rules match whole expressions, so they go quiet behind it:
`prefer-typed-schema-decoder`, `missed-pipeable-opportunity`,
`catch-all-tag-dispatch-to-catch-tag` and others.

It reports:

- **Held codecs**: `const decodeUser = Schema.decodeUnknownEffect(User)`, even
  exported or used several times. One with options is reported only when it has
  a single use in its own file.
- **Second names**: `const a = b`, `const orDie = Effect.orDie` and
  `const { orDie } = Effect`.
- **Held operators**: `const toDie = Effect.catch(…)` or a `flow(…)` used once.
- **One-use helpers**: a small function with a single use, with a higher size
  limit where it sits inside an Effect expression.

It leaves alone what earns a name: exported, generic and recursive functions,
type guards, hooks and React components, named `Effect.fn('…')` spans, regexes,
bit arithmetic, and functions that would not fit at their call. It also says
nothing where inlining might change what the code does: a parameter default or
rest, a name that means another variable at the call, or an argument that would
be read later, in another order or not at all. Vendored code is exempt. It has no
options, and a comment does not exempt a helper. Where a name is worth keeping,
disable the line with the reason:

```ts
// oxlint-disable-next-line indirection/no-needless-indirection -- one of two parallel lists, kept side by side
const rootChecks = …
```

Generated code passes the rule.

Existing repos, in order:

1. Bump the shoemaker packages to this release, run `bun install`, then
   `bun run shoemaker:sync`. Sync rewrites `infra/profile.ts` and
   `infra/infisical.ts`, so don't edit those by hand.
2. Sync never rewrites starter files. Fix these two if the repo has them:
   - An Effect UI app's `src/App.ts`: move the `AppRoute.match(…)` of
     `pageTitle` into `head`, as `const title = AppRoute.match(model.route, …)`,
     and use `title` in `Head.title`.
   - `alchemy.run.ts`, when a single app binds a domain: replace
     `domain: host('example.com')` with the expression `host` returns, the
     domain filled in, and delete `host`. With two or more domains it stays.
3. Run `bun run lint:check` and fix the held codecs first. Apply each one where
   the value is, `Schema.decodeUnknownEffect(User)(value)`, and keep only the
   schema at module level: name an inline schema (`const Users =
   Schema.Array(User)`) instead of its decoder. For an exported codec, export
   the schema and update its importers. A codec that is part of a published
   package's API keeps its name, with a disable.
4. Lint again before going on. Effect's rules can now see those calls and may
   report real problems, most often `decodeUnknown*` on a value that already
   has the schema's type: use `decodeEffect` or `decodeOption` there.
5. Inline the one-use helpers, and move their comments with them. Where a
   helper fills a hole in a long template string, make it a local const above
   the template instead.
6. Turn a named condition (`isBehind(a, b)`) into a local const of the same
   name right above the `if`, so the name stays. Keep the order of the checks
   when an earlier one guards a later one.
7. Don't force an inline that reads worse, or that only typechecks with a cast.
   Give the value a typed local const, or keep the helper with a disable and
   its reason.
8. Run oxfmt, typecheck and the tests. Never run `infra:*` to test the change
   to `alchemy.run.ts`; typecheck proves it.
