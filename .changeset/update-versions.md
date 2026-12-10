---
'shoemaker': patch
'shoemaker-knip-config': patch
'shoemaker-oxfmt-config': patch
'shoemaker-oxlint-config': patch
'shoemaker-oxlint-plugins': patch
'shoemaker-spanoptic': patch
---

Generated repos get newer dependency versions:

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
