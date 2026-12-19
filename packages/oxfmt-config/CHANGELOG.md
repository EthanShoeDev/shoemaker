# shoemaker-oxfmt-config

## 0.2.19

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

## 0.2.18

No changes in this release.

## 0.2.17

No changes in this release.

## 0.2.16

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

## 0.2.15

No changes in this release.

## 0.2.14

No changes in this release.

## 0.2.13

### Patch Changes

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `tmp/` stays out of every check. The root `tsconfig.json` excludes `tmp`,
  `dist` and `coverage`: `tsc` doesn't read `.gitignore`, so the root
  `typecheck` was type-checking clones left in `tmp/`. oxlint, oxfmt, knip and
  jscpd now ignore `**/tmp/**` explicitly instead of only through `.gitignore`.
  `shoemaker sync` rewrites `tsconfig.json` and `.jscpd.json`.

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

### Patch Changes

- [`c1baaaf`](https://github.com/EthanShoeDev/shoemaker/commit/c1baaaf7a7753bd0dc4bfa5163176fb3fcdab883) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The formatter and jscpd skip drizzle-kit's migration snapshots
  (`**/migrations/*/snapshot.json`). They are generated, and each repeats most of
  the one before, so a repo's second migration failed `jscpd:check`.

## 0.2.4

No changes in this release.

## 0.2.3

No changes in this release.

## 0.2.2

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

### Patch Changes

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Ignore `.external/` (reference repos cloned for agents to read) instead of
  `docs/cloned-repos-as-docs/`: generated repos gitignore it, and the shared
  oxlint, oxfmt and knip configs, jscpd and VS Code skip it.

## 0.1.1

No changes in this release.
