# shoemaker-oxlint-config

## 0.2.16

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.16

## 0.2.15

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
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.15

## 0.2.14

### Patch Changes

- [`eb78f35`](https://github.com/EthanShoeDev/shoemaker/commit/eb78f35b7f655e9d29e20626dd7278dd12638ff5) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Effect 4.2.0, with Alchemy and Effect UI from npm:
  
  - Every Effect package moves to 4.2.0.
  - Effect UI ships inside `effect` (`effect/ui`, `effect/ui/html`,
    `effect/ui/kit`), so new apps depend on no `@effect/ui` snapshot.
    `@effect/ui-native` and `@effect/ui-devtools` come from npm at `effect`'s
    version, and the root overrides hold them there with the rest of the Effect
    family. The generated AGENTS.md points agents at the Effect UI guide in each
    app's `node_modules/effect/AGENTS.md`.
  - Alchemy comes from npm: every `alchemy` and `@alchemy.run/*` package at
    `2.0.0-beta.88`, and the `@distilled.cloud/*` SDKs at `1.0.0-rc.23`. No
    more pkg.alchemy.run preview builds that disappear a week after `main`
    moves. Packages a repo added itself (`@alchemy.run/sql`) are held to the
    same release.
  
  Sync rewrites the manifests, configs, catalog and overrides. Effect UI
  starter files are yours, so their imports move by hand. In a repo with an
  Effect UI app:
  
  1. Run `bunx shoemaker@latest sync`, then `bun install`.
  2. In every Effect UI app, move imports from the `@effect/ui` snapshot to
     `effect`, leaving `@effect/ui-native` and `@effect/ui-devtools` as they
     are:
     - `'@effect/ui'` → `'effect/ui'`
     - `'@effect/ui/<path>'` → `'effect/ui/<path>'` (for example
       `'@effect/ui/html/HtmlServerHttp'` → `'effect/ui/html/HtmlServerHttp'`)
     - `'@effect/ui-kit'` → `'effect/ui/kit'`
     - `'virtual:@effect/ui/document'` → `'virtual:effect/ui/document'`
     - `/// <reference types="@effect/ui/html/HtmlServerViteDocument" />` →
       `/// <reference types="effect/ui/html/HtmlServerViteDocument" />`
  
     To find them: `grep -rnE "@effect/ui(['\"/]|-kit)" apps packages --include='*.ts' --include='*.tsx'`.
  3. Delete `@effect/ui` and `@effect/ui-kit` from each Effect UI app's
     `package.json`, the root `package.json` catalog and its `overrides`. Sync
     merges into those files and never removes a key, so they stay until you
     do. Then run `bun install` again.
  4. Run `bun run typecheck` and fix what Effect 4.2 changed in your own code.
     Ones this repo hit: `Yaml.parse` returns a `Result`, as `Json5.parse` and
     `Toml.parse` already did, rather than throwing; `FileSystem.glob` takes a `PathFilter`
     (`PathFilter.select([pattern, PathFilter.exclude('**/dist')], { dot: true })`)
     instead of `dot`/`exclude` options; every `SqlClient` now has `batch`.
  5. Run `bun run effect-versions:check`. If a package still resolves an
     older `@effect/*`, add it to the root `overrides` at
     `effect`'s version, as the check says, and run `bun install`.

- [`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Remove the `varlock` option, the `env-access/no-raw-env-access` rule, and its
  plugin from `shoemaker-oxlint-plugins`. Enable `effecttsgo/process-env-in-effect`
  at `error` so Effect code reads environment variables through `Config` while
  code outside Effect (Vite, Expo, plain scripts) may read `process.env`. Delete
  `varlock: true` from `oxlint.config.ts` if present.
- Updated dependencies [[`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24)]:
  - shoemaker-oxlint-plugins@0.2.14

## 0.2.13

### Patch Changes

- [`8ffe21c`](https://github.com/EthanShoeDev/shoemaker/commit/8ffe21cbe44165fb994386b54b7c310395e89f08) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Two new app kinds on [Effect UI](https://github.com/Effect-TS/ui), the Effect
  team's frontend framework:
  
  - `effect-ui`: a web app on `@effect/ui/html`. It takes `rendering` and
    `domain` as a Foldkit app does. With `ssr` (the default), `vite build`
    prerenders the server entry's paths and emits a web handler. On Cloudflare a
    Worker serves that handler behind the built files, and on AWS the site is
    static.
  - `effect-ui-native`: an iOS and Android app on `@effect/ui-native`, an Expo
    dev-client project that renders with no React. It gets everything an `expo`
    app does, `androidRelease` included.
  
  Effect UI isn't on npm. Every `@effect/ui*` package is a pkg.pr.new snapshot
  of one commit, and the root `package.json` overrides `@effect/ui` (and
  `@effect/ui-kit`, devtools' peer) to it. The wizard now lists Effect UI before
  Foldkit, which it calls legacy. `adopt` and `doctor` know both kinds, and
  `shoemaker-oxlint-config` gains an `effectUi` flag.
  
  Existing repos change only when they add one of these apps. One exception: a
  repo with two apps that ship Android releases now keeps their identical
  `android-release.ts` helpers out of jscpd.

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `tmp/` stays out of every check. The root `tsconfig.json` excludes `tmp`,
  `dist` and `coverage`: `tsc` doesn't read `.gitignore`, so the root
  `typecheck` was type-checking clones left in `tmp/`. oxlint, oxfmt, knip and
  jscpd now ignore `**/tmp/**` explicitly instead of only through `.gitignore`.
  `shoemaker sync` rewrites `tsconfig.json` and `.jscpd.json`.
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.13

## 0.2.12

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.12

## 0.2.11

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.11

## 0.2.10

### Patch Changes

- [`2485944`](https://github.com/EthanShoeDev/shoemaker/commit/24859442a6d3a873cb78fd860f75d5bacd08128f) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `no-restricted-imports` now bans packages Effect replaces, and the error says
  what to use: `jsonc-parser`, `json5`, `comment-json` and `strip-json-comments`
  (`Json5`), `yaml` and `js-yaml` (`Yaml`), `smol-toml`, `toml` and `@iarna/toml`
  (`Toml`), `zod` and `valibot` (`Schema`). Type imports and vendored code are
  exempt. Add more with the `bannedImports` option.
  
  In an existing repo, for each new error:
  
  1. Follow the error's help to replace the import.
  2. Keep the package only for what Effect lacks, such as writing YAML or TOML,
     editing a file without losing comments, or a library that needs Zod. Put
     `// oxlint-disable-next-line no-restricted-imports -- <reason>` above it.
  3. Once nothing imports the package, remove it from `package.json` and the
     catalog.
  4. If `oxlint.config.ts` sets `no-restricted-imports`, in `rules` or in an
     override, that block's options replace the shared bans for its files. Move
     each `rules` entry to `bannedImports` (`{ packages, importNames?, message }`;
     a `group` glob becomes its package names). In an override, set the rule to
     `restrictedImports([...effectReplacements, ...yours])`; both are exported
     from `shoemaker-oxlint-config`.
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.10

## 0.2.9

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.9

## 0.2.8

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.8

## 0.2.7

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.7

## 0.2.6

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.6

## 0.2.5

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.5

## 0.2.4

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.4

## 0.2.3

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.3

## 0.2.2

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.1

## 0.2.0

### Patch Changes

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Ignore `.external/` (reference repos cloned for agents to read) instead of
  `docs/cloned-repos-as-docs/`: generated repos gitignore it, and the shared
  oxlint, oxfmt and knip configs, jscpd and VS Code skip it.
- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies []:
  - shoemaker-oxlint-plugins@0.1.1
