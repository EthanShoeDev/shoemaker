---
'shoemaker-oxlint-config': patch
'shoemaker-oxlint-plugins': patch
---

A new lint rule, `detached-run/no-detached-effect-run`, reports
`Effect.runPromise`, `runSync`, `runFork`, `runCallback` and their `Exit`
forms where an Effect is what calls them. Such a run has a fiber of its own: it
sees no service, logger or span of the Effect around it, and goes on when that
one is interrupted.

`effecttsgo/run-effect-inside-effect` already reports a run that a generator
calls or pipes into. The new rule also finds the ones a generator passes on
(`Arr.map(effects, Effect.runSync)`), the ones a named function hides, through
any number of functions in the same file, and the ones in a callback of
`Effect.*`, `Layer.*` or `Stream.*`. Entry points, managed runtimes and
`Effect.run*With` are not reported, and vendored code is exempt.

Existing repos, after `bun run lint:check` reports one:

1. If the caller can take an Effect, return it and drop the `Effect.run*`.
2. If a Promise or a plain callback is needed (a server's handler, a library's
   listener), run with what the Effect around it has:
   `const services = yield* Effect.context<R>()`, then
   `Effect.runPromiseWith(services)(effect)`. Pass `services` to the function,
   or declare the function inside the Effect.
3. If what it runs is a plain function in `Effect.sync`, call the function, or
   use `Promise.try` where a Promise is expected.
4. If the run is meant to outlive its caller, disable the line with that
   reason.
