---
'shoemaker-typescript-config': patch
---

Turn on `noImplicitReturns` in `tsconfig.base.json`, as Maple does: a
function that returns a value on some paths must not fall off the end on
another. Return types can still be inferred.

To bring an existing repo along:

1. **Update.** Run `bunx shoemaker sync`, then `bun install`.
2. **Find them.** Run `bunx turbo run typecheck --continue`. Each `TS7030`
   ("Not all code paths return a value") is a function to finish.
3. **Fix.** Return on the missing path: the value that path means
   (`return undefined` when absence is the answer, or `Option.none()`), or
   make the branches exhaustive so the last one returns.
