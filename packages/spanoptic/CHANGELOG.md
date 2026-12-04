# shoemaker-spanoptic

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
