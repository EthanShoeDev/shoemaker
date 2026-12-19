# shoemaker-oxlint-plugins

## 0.2.19

### Patch Changes

- [`9a26a7e`](https://github.com/EthanShoeDev/shoemaker/commit/9a26a7e93272ccccf7ed1daef0f28a8771e7867a) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Import Effect from its barrels under its own names, as Effect's docs do:
  `import { Array, Effect } from 'effect'` and `import { HttpClient } from 'effect/http'`,
  never `effect/Effect` or `Array as Arr`.
  
  - `shoemaker-typescript-config` sets `barrelImportPackages: ["effect"]` on the
    language service plugin, which turns on `effecttsgo/prefer-barrel-import`
    (already at `error`) and makes auto-import write the barrel form.
  - `shoemaker-oxlint-plugins` adds `effect-imports/no-renamed-effect-import`,
    on at `error` in `shoemaker-oxlint-config`. It reports a renamed named
    import from `effect` or `effect/*`. Namespace imports are not checked.
  - `shoemaker doctor` gains `effect-import-style`: a tsconfig that sets its own
    `plugins` replaces the shared entry whole, so it must keep the language
    service with `barrelImportPackages` or `namespaceImportPackages` for
    `effect`.
  - Generated code imports from the barrels without aliases.
  - `shoemaker-alchemy` keeps Alchemy's one-module-at-a-time style
    (`namespaceImportPackages`), so its modules load without the barrel during
    Alchemy runs.
  
  To bring an existing repo along:
  
  1. **Update.** Run `bunx shoemaker sync`, then `bun install`, so the repo has
     this version of the shoemaker packages.
  2. **List the work.** Run `bunx turbo run lint:check --continue`. Every
     `effecttsgo(prefer-barrel-import)` and
     `effect-imports(no-renamed-effect-import)` report is a line to change.
  3. **Deep imports.** Rewrite `import * as X from 'effect/X'` as
     `import { X } from 'effect'`, and `import * as X from 'effect/http/X'` as
     `import { X } from 'effect/http'` (the same for every subpath), merged into
     the file's existing import from that barrel. A named import from a module
     (`import type { PlatformError } from 'effect/PlatformError'`) becomes an
     import of the module from the barrel, and its uses are qualified
     (`PlatformError.PlatformError`).
  4. **Aliases.** Import each export under its own name (`Array as Arr` becomes
     `Array`) and rename its uses in the file, spreads included
     (`Arr.map` and `...Arr.map` become `Array.map`). Do the same in template
     strings that emit code, such as generators.
  5. **Native globals.** In a file that now imports Effect's `Array`, `String`,
     `Number`, `Boolean` or `Record`, the bare name is Effect's module. Run
     `bunx turbo run typecheck`: an error that the module has no call signature
     (`String(n)`) or no such member (`Array.from`) marks a native use. Write
     `globalThis.String(n)` or `globalThis.Array.from(...)` there.
  6. **Packages that keep the deep style.** For a package written in Alchemy's
     style, set in its tsconfig
     `"compilerOptions": { "plugins": [{ "name": "@effect/language-service", "diagnostics": false, "namespaceImportPackages": ["effect"] }] }`,
     and list `@effect/language-service` (`catalog:`) in its devDependencies.
  7. **Check.** Run `bunx turbo run lint:check`, `bun run test` and
     `bunx shoemaker doctor` until all pass.

## 0.2.18

No changes in this release.

## 0.2.17

No changes in this release.

## 0.2.16

### Patch Changes

- [`b8aae2b`](https://github.com/EthanShoeDev/shoemaker/commit/b8aae2bc0de070261a591edc83ef9bec4d2cadc3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A new lint rule, `detached-run/no-detached-effect-run`, reports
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

- [`b8aae2b`](https://github.com/EthanShoeDev/shoemaker/commit/b8aae2bc0de070261a591edc83ef9bec4d2cadc3) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A new lint rule, `indirection/no-needless-indirection`, reports a name that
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

- [`0c65456`](https://github.com/EthanShoeDev/shoemaker/commit/0c65456656a92e56f343817490cb81023ce4e6e2) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `effect`: 4.2.0 → 4.2.1
  - `tanstackRouter`: ^1.170.46 → ^1.171.0
  - `expoSdk`: ~58.1.1 → ~58.1.2
  - `@effect/tsgo`: 0.74.4 → 0.76.2
  - `oxlint`, `@oxlint/plugins`: 1.96.0 → 1.97.0 (`@effect/tsgo` 0.76.2 lists it)
  - `oxfmt`: 0.81.0 → 0.82.0
  - `knip`: ^6.51.0 → ^6.55.0
  - `@tanstack/eslint-plugin-query`: ^5.108.4 → ^5.108.7
  - `turbo`: ^2.11.13 → ^2.11.14
  - `tsdown`: ^0.23.8 → ^0.23.9
  - `rulesync`: 43.20.0 → 45.0.0
  - `vite`: ^8.4.1 → ^8.4.2
  - `@tanstack/react-start`: ^1.170.0 → ^1.170.1
  - `@tanstack/router-plugin`: ^1.170.0 → ^1.170.1
  - `@tanstack/react-query`: ^5.108.4 → ^5.108.7
  - `flow-remove-types`: ^2.343.0 → ^2.346.0
  - `expo-router`: ~58.0.34 → ~58.0.35
  - `expo-status-bar`: ~58.0.5 → ~58.0.6
  - `react-native-screens`: ~4.30.1 → ~4.31.0
  - `react-native`: 0.88.1 → 0.88.2
  - `uniwind`: ^1.14.0 → ^1.14.1
  
  `shoemaker-oxlint-config` and `shoemaker-oxlint-plugins` peer on oxlint 1.97.0
  and `@effect/tsgo` 0.76.2, which brings two lint changes:
  
  - `effecttsgo/missed-pipeable-opportunity` also reports nested data-first and
    data-last calls: `Option.getOrElse(Option.map(x, f), g)` becomes
    `x.pipe(Option.map(f), Option.getOrElse(g))`.
  - `effecttsgo/prefer-effect-number` is new: hand-written clamps, sums and
    `n => n + 1` callbacks become their `effect/Number` functions.
  
  Generated code follows both. `shoemaker-spanoptic` moves to `@opentui/core`
  0.9.17.
  
  Existing repos, in order:
  
  1. `bun run shoemaker:sync`, then `bun install`. A version the repo already
     raised past these stays as it is.
  2. `bun run lint:check`. Sync does not rewrite starter files, so an Effect UI
     app's `src/main.ts`, a frontend package's `src/api-client.ts` and the
     repo's own code can fail the two rules above.
  3. Their fixes are suggestions, which `--fix` alone skips. Once those two
     rules are the only ones failing, run oxlint with
     `--fix --fix-suggestions`, then oxfmt, typecheck and run the tests. Fix
     what is left by hand. Undo any `.pipe` put on a deployed Alchemy resource
     (`db.pipe(Cloudflare.D1.QueryDatabase, …)`): its properties are outputs, so
     that compiles and fails when it runs. Write
     `Cloudflare.D1.QueryDatabase(db).pipe(…)`.
  4. Repos with `.rulesync/`: run `bun run agents:sync` and review the diff.
     rulesync 45 writes Codex's `experimentalEnvironment` as `environment_id`.

## 0.2.15

No changes in this release.

## 0.2.14

### Patch Changes

- [`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Remove the `varlock` option, the `env-access/no-raw-env-access` rule, and its
  plugin from `shoemaker-oxlint-plugins`. Enable `effecttsgo/process-env-in-effect`
  at `error` so Effect code reads environment variables through `Config` while
  code outside Effect (Vite, Expo, plain scripts) may read `process.env`. Delete
  `varlock: true` from `oxlint.config.ts` if present.

## 0.2.13

No changes in this release.

## 0.2.12

No changes in this release.

## 0.2.11

No changes in this release.

## 0.2.10

No changes in this release.

## 0.2.9

No changes in this release.

## 0.2.8

No changes in this release.

## 0.2.7

No changes in this release.

## 0.2.6

No changes in this release.

## 0.2.5

No changes in this release.

## 0.2.4

No changes in this release.

## 0.2.3

No changes in this release.

## 0.2.2

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.1

No changes in this release.
