# shoemaker-spanoptic

## 0.0.7

### Patch Changes

- [`c265de8`](https://github.com/EthanShoeDev/shoemaker/commit/c265de84f72fd03c812a4a90d39ee3adeb18c398) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `expoSdk`: ~58.1.3 → ~58.1.4
  - `oxfmt`: 0.82.0 → 0.83.0
  - `knip`: ^6.56.0 → ^6.56.2
  - `jscpd`: ^5.4.3 → ^5.4.4
  - `@tanstack/eslint-plugin-query`: ^5.108.7 → ^5.108.9
  - `eslint-plugin-playwright`: ^2.12.2 → ^2.12.3
  - `turbo`: ^2.11.14 → ^2.11.17
  - `tsdown`: ^0.23.10 → ^0.23.11
  - `bun-types`: ^1.4.5 → ^1.5.0
  - `rulesync`: 47.0.0 → 51.0.0
  - `@types/react`: ^19.3.3 → ^19.3.4
  - `vite`: ^8.4.2 → ^8.4.4
  - `@tanstack/react-query`: ^5.108.7 → ^5.108.9
  - `flow-remove-types`: ^2.346.0 → ^2.348.0
  - `expo-router`: ~58.1.0 → ~58.1.1
  - `typescript`: ^7.0.2 → 7.0.2, exact
  - nixpkgs in a new repo's `flake.lock`: 5845f98 → 1e69be9
  
  Bun moves from 1.4.5 to 1.5.0: `packageManager`, `devEngines`, the flake's
  overlay (new archive hashes) and the CI setup action, and `doctor`'s
  `bun-version` check expects 1.5.0.
  
  TypeScript is exact because `bun install` fails on 7.1.2, which `^7.0.2` now
  resolves to: the `prepare` script's `effect-tsgo patch` refuses a TypeScript
  that `@effect/tsgo` 0.78.0, its newest release, doesn't support.
  
  `shoemaker-spanoptic` moves to `@opentui/core` 0.9.19, and the config packages
  to the knip, oxfmt and lint plugin versions above.
  
  Existing repos, in order:
  
  1. If the root catalog has `typescript` at 7.1 or later, set it to `7.0.2`: sync
     never lowers a version the repo raised itself.
  2. Run `bun run shoemaker:sync`.
  3. Re-enter the dev shell, so it has Bun 1.5.0, then run `bun install`.
  4. Move the tag by hand in a Dockerfile on `oven/bun:1.4.5`; `doctor` reports it.

## 0.0.6

### Patch Changes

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

## 0.0.5

### Patch Changes

- [`9e772c8`](https://github.com/EthanShoeDev/shoemaker/commit/9e772c8162c9cd55a226577735477686faff6259) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Generated repos get newer dependency versions:
  
  - `expoSdk`: ~58.1.0 → ~58.1.1
  - `@effect/tsgo`: 0.74.1 → 0.74.4
  - `oxlint`, `@oxlint/plugins`: 1.95.0 → 1.96.0 (`@effect/tsgo` 0.74.4 lists it)
  - `knip`: ^6.49.0 → ^6.51.0
  - `nx`: ^24.1.0 → ^24.1.1
  - `tsdown`: ^0.23.7 → ^0.23.8
  - `@changesets/changelog-github`: ^2.0.0 → ^2.0.1
  - `@fission-ai/openspec`: 2.2.0 → 2.3.0
  - `vite`: ^8.4.0 → ^8.4.1
  - `@vitejs/plugin-react`: ^6.3.0 → ^6.3.1
  - `expo-router`: ~58.0.33 → ~58.0.34
  
  `shoemaker-oxlint-config` and `shoemaker-oxlint-plugins` peer on oxlint 1.96.0
  and `@effect/tsgo` 0.74.4. oxlint 1.96 adds six `vitest/padding-around-*`
  rules (`all`, `expect-groups`, `describe-blocks`, `before-all-blocks`,
  `before-each-blocks`, `after-each-blocks`); `shoemaker-oxlint-config` turns
  them off with the other padding rules, since blank-line layout is not a lint
  concern. `shoemaker-spanoptic` moves to `@opentui/core` 0.9.13.
  
  Existing repos: `bun run shoemaker:sync`, then `bun install`. A version the
  repo already raised past these stays as it is.

## 0.0.4

### Patch Changes

- [`0d0c717`](https://github.com/EthanShoeDev/shoemaker/commit/0d0c7179578fc965546c8d3a41f4397aa4e4b174) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Spans come from an Effect `Tracer` instead of the OpenTelemetry SDK, which
  drops `@effect/opentelemetry` and the three `@opentelemetry/*` packages.
  Attributes set after a span starts now show in the details panel.
  Spans Effect does not sample (`sampled: false`, below
  `Tracer.MinimumTraceLevel`, or under such a span) are left out, and logs are no
  longer also recorded as span events, which nothing read.

## 0.0.3

### Patch Changes

- [`f243bc6`](https://github.com/EthanShoeDev/shoemaker/commit/f243bc6ba59ac703a1c2996ab422678ff2eb611b) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Moves to OpenTelemetry 3 and OpenTUI 0.8. The tracer provider now comes from
  `@opentelemetry/sdk-trace` (`TracerProvider`), which replaces the deprecated
  `@opentelemetry/sdk-trace-base`, with `@opentelemetry/resources` 3. Effect is
  4.1.1.

## 0.0.2

### Patch Changes

- [`ecdfb45`](https://github.com/EthanShoeDev/shoemaker/commit/ecdfb451f77bc5cfc5ba05d106561c7aea157aa1) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Move to Effect 4.1.0, and pin `@effect/platform-node-shared` alongside it so
  `bunx shoemaker` no longer crashes with "Cannot find module
  'effect/crypto/Aead'" when `@effect/platform-bun`'s `^` range resolves past
  the pinned `effect`. Generated repos now get Effect 4.1.0; foldkit apps will
  not build until foldkit supports it.
