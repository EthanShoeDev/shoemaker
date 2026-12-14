# shoemaker-oxlint-plugins

Generic [oxlint JS plugins](https://oxc.rs/docs/guide/usage/linter/js-plugins.html) shared by every shoemaker repo, plus a vendored copy of [anti-slop](https://github.com/dmmulroy/anti-slop). You normally do not list these yourself: [`shoemaker-oxlint-config`](../oxlint-config) resolves and enables them.

Each subpath export is one plugin. In the workspace, exports point at `src/*.ts` (oxlint type-strips them under Node); the published package points at `dist/*.mjs` built by tsdown, because Node refuses to type-strip files under `node_modules`.

## Custom rules

| Rule | Export | Why |
| --- | --- | --- |
| `disable-comments/require-description` | `./require-disable-description` | Every `eslint-disable`/`oxlint-disable` directive must carry a `-- reason`; an empty reason after `--` does not count. Also forbids `@effect-diagnostics` comments, which silence tsgolint but escape `reportUnusedDisableDirectives`, so Effect rules are suppressed with `oxlint-disable` like every other rule. |
| `dynamic-import/no-unexplained-dynamic-import` | `./no-unexplained-dynamic-import` | Static imports are the default because bundlers, knip and typecheck can see them. A dynamic `import()` needs a `// dynamic-import -- reason` comment on the line above its statement, above the import, or on the import itself. |
| `import-boundaries/no-cross-package-relative-imports` | `./no-cross-package-relative-imports` | A relative import may not leave its package (the nearest directory with a `package.json`). Cross-package code goes through the target's package name and a declared workspace dependency, so typecheck, knip and task-runner caching see the edge. The message names the target package from its `package.json`, so no scope option is needed. |
| `detached-run/no-detached-effect-run` | `./no-detached-effect-run` | `Effect.runPromise`, `runSync`, `runFork`, `runCallback` and their `Exit` forms start a fiber of its own: without the services, logger and span of the Effect that calls them, and not interrupted with it. `effecttsgo/run-effect-inside-effect` reports one that a generator calls or pipes into; this rule reports one it passes on (`Array.map(effects, Effect.runSync)`), follows the names of functions within the file, through any number of them, and reads the callbacks of `Effect.*`, `Layer.*` and `Stream.*`. The fix is to return the Effect, or to take `Effect.context()` and use `Effect.runPromiseWith(services)`. Entry points, managed runtimes, functions only kept as a value (`Layer.succeed`) and calls from another file are not reported. |
| `indirection/no-needless-indirection` | `./no-needless-indirection` | Effect's rules match whole expressions, so a name that only stands in for code used once hides that code from them (`prefer-typed-schema-decoder`, `missed-pipeable-opportunity`, `catch-die-to-or-die`, …). Flags held codecs (`const decode = Schema.decodeUnknownEffect(P)`), held operators, second names (`const a = b`) and small functions used in one place, with a higher size limit where the function sits inside an Effect expression. Exported, recursive, generic, async and type-guard functions, hooks, React components and what is passed to a hook, named `Effect.fn` spans, regexes, bit arithmetic, multi-line templates, functions that would not fit at their call or might not do the same there (parameter defaults and rests, a name that means another variable at the call, an argument that would be read later, in another order or not at all), and operators and arguments that would make or compute something again at each use are left alone. It reads syntax only: oxlint gives JS plugins no types, and `tsc` reports the few helpers whose signature was doing work. Keep anything else with a disable and its reason. |
| `effect-imports/no-renamed-effect-import` | `./no-renamed-effect-import` | Effect's exports are imported under their own names, as Effect's docs do: `import { Array, String } from 'effect'`, not `Array as Arr`. In a file that imports one, the bare name is Effect's module and `globalThis.String` is the native one; the compiler reports a native call left on the shadowed name, since the module has no call signature or no such member. Namespace imports (`import * as Arr from 'effect/Array'`) are not checked, so code in Alchemy's one-module-at-a-time style keeps its aliases. |
| `route-active/no-render-time-match-route` | `./no-render-time-match-route` | A render-time call of a `useMatchRoute()` result is memoized forever by the React Compiler (TanStack/router#4499), so active states freeze on mount. Event-time calls are fine. The file documents when the rule can be deleted. |
| `backdrop-filter/no-backdrop-filter` | `./no-backdrop-filter` | Tailwind `backdrop-*` filter utilities, `[backdrop-filter:…]` and `backdropFilter` style keys re-filter everything behind the element every frame and make open/close animations stutter. |

Retired: `unknown-cast/require-comment` (`anti-slop/no-chained-type-assertions` covers `as unknown as`), `prefer-effect/*` (covered upstream by `@effect/tsgo`), and `env-access/no-raw-env-access` (`effecttsgo/process-env-in-effect` enforces Effect `Config` in Effect code while Vite, Expo and plain scripts read `process.env` directly).

## Vendored anti-slop

`./vendor/anti-slop` (plugin `anti-slop`) and `./vendor/anti-slop/effect` (plugin `anti-slop-effect`) are dmmulroy/anti-slop at `c44ef22`, MIT. See [`src/vendor/anti-slop/UPSTREAM.md`](src/vendor/anti-slop/UPSTREAM.md) for the local delta (`?? null`), how to refresh, and why the tree is excluded from lint and format. `shoemaker-oxlint-config` turns every rule on and off-lists the rejected ones with reasons.

## Development

```sh
bun run test       # custom rule suites (test/) + vendored RuleTester suites
bun run typecheck
bun run build      # dist/ for publishing
```

Tests use oxlint's own `RuleTester` (`oxlint/plugins-dev`). The path-based rules run against the fixture repo in `test/fixtures/repo`. `@oxlint/plugins` must match the `oxlint` version exactly; both are pinned in the root catalog.
