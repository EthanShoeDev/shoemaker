# shoemaker-typescript-config

## 0.2.21

No changes in this release.

## 0.2.20

No changes in this release.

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

- [`a962450`](https://github.com/EthanShoeDev/shoemaker/commit/a9624502bef4e5ffa9644e4af09dd140d88d0389) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Turn on `noImplicitReturns` in `tsconfig.base.json`, as Maple does: a
  function that returns a value on some paths must not fall off the end on
  another. Return types can still be inferred.
  
  To bring an existing repo along:
  
  1. **Update.** Run `bunx shoemaker sync`, then `bun install`.
  2. **Find them.** Run `bunx turbo run typecheck --continue`. Each `TS7030`
     ("Not all code paths return a value") is a function to finish.
  3. **Fix.** Return on the missing path: the value that path means
     (`return undefined` when absence is the answer, or `Option.none()`), or
     make the branches exhaustive so the last one returns.

## 0.2.18

No changes in this release.

## 0.2.17

No changes in this release.

## 0.2.16

No changes in this release.

## 0.2.15

No changes in this release.

## 0.2.14

No changes in this release.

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
