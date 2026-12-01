# Design

## Context

Requirements are in the specs (`effect-ui-app`, `effect-ui-native-app`, `effect-ui-versions`). The current state that shapes the approach:

- **Effect UI** ([Effect-TS/ui](https://github.com/Effect-TS/ui), read at `9a74c82`, 2026-12-01):
  - The repo started 2026-11-15. `@effect/ui-native` landed 2026-11-27 (PR #423) and has had about 50 commits since. Since #691 (2026-11-30), it runs on React Native 0.83 and later.
  - Nothing is on npm. Each `main` commit publishes `https://pkg.pr.new/Effect-TS/ui/<pkg>@<sha>`, which answers with the tarball directly.
  - Every package peers on `@effect/ui` at `^0.0.0`. Upstream says installing one snapshot alone fails to resolve that peer from npm.
  - `@effect/ui-devtools` also peers on `@effect/ui-kit`, which its overlay imports. The peer is not optional, so bun installs it, and npm has no such package.
  - npm answers 401 for the `@effect/ui*` names.
  - Upstream's own code is linted as experimental API throughout, and names a module after the component it exports (`App.ts`).
  - `@effect/ui` needs `strict` and `exactOptionalPropertyTypes`. `shoemaker-typescript-config` already sets both.
  - It peers on `effect ^4.1.4`; `versions.ts` pins `4.1.7`.
  - `@effect/ui` ships `LLMS.md` as `AGENTS.md` in the package.
- **Web hosting in Effect UI**:
  - `BrowserHost.mount` (client only).
  - `@effect/ui/html/HtmlServerVite`, which needs a server entry exporting a `default` HttpRouter Layer (`HtmlServerHttp.layerHttp`) and `prerender`:
    - In dev, it renders through that entry.
    - `vite build` writes each prerendered path plus `404.html` into the client `outDir`.
    - With `serverOutDir`, it also emits `index.js` exporting `handler` and `dispose` from `HttpRouter.toWebHandler`.
  - Unlike Foldkit's SSR, the HTML template stays in `index.html`, with an `<!--app-html-->` marker.
  - No upstream example deploys the handler to Workers. The plugin only notes that a Worker-targeted entry must also import in Node at build time.
- **Native hosting** (`@effect/ui-native`):
  - `NativeApp.register(NativeApp.mount(App, props))` replaces Expo's React entry, and `NativeHost` drives `nativeFabricUIManager` directly.
  - `NativeMetro.withEffectUi(ExpoMetro.getDefaultConfig(...))` pre-bundles release builds with Vite whenever `NODE_ENV=production`, which `expo export` and Gradle's release tasks set.
  - `NativeRouter.layer({ routes, prefixes })` plus the kit's `Stack` give screens, Android Back and deep links.
  - `NativeVitest.plugin()` runs kit imports in Node, and needs `flow-remove-types` and `sucrase`.
  - The example (`examples/native`) is an Expo 58.1 / RN 0.88.1 dev-client app, the same pins `versions.ts` holds.
- **Shoemaker today**:
  - `foldkit.ts` generates both renderings from one `App` with `rendering` and `domain`, and `appOptionProblem` rejects those options elsewhere.
  - `expo.ts` and `expo-release.ts` key everything on `kind === 'expo'`, as do `hasAndroid` (nix), `bunfig.toml`, the Expo editor extension, turbo's root inputs and `androidReleaseProblem`.
  - `alchemy.ts` maps kinds to `Website` constructors. Alchemy has `Website.Foldkit` but nothing for Effect UI. `Cloudflare.Website.StaticSite` takes a build `command`, an `outdir`, an optional Worker `main` in front of the assets, and asset routing.
  - `update-versions.ts` only moves specs matching `^[~^]?x.y.z(-pre)?$` and leaves the rest alone, but it looks every pin up on npm first, so a name npm doesn't serve fails the run. `admits()` treats a URL as making no claim.
  - `.jscpd.json` has a threshold of 0, and each app with `androidRelease` gets the same owned `android-release.ts`.
  - The root manifest already writes `overrides` for the Effect family (`root/package-json.ts`).

## Goals / Non-Goals

**Goals:**
- A web app that does what a Foldkit app does today (render modes, domain, deploys), so a new site never has to start on Foldkit.
- A native app on the official host that reuses every piece of Expo plumbing shoemaker already has.
- One commit to bump for all of Effect UI, and e2e proving each bump.

**Non-Goals:**
- Wrapping `@effect/ui-kit` or devtools features beyond the Vite overlay.
- Pointer events, macOS through react-native-macos, Expo Go support.
- An Alchemy `Website.EffectUi` upstream. It is possible later, but this change uses the generic constructors.

## Decisions

### 1. Two app kinds, `effect-ui` and `effect-ui-native`
The kinds are named after their packages. Each has its own generator and its own valid options, which is how `foldkit` and `expo` are modelled today.
- **Rejected: one `effect-ui` kind with a `platform` option.** The two share no generated files, take different options (`rendering` and `domain` against `androidRelease`) and need different toolchains. One kind would push every check into `kind + platform` pairs.
- **Default names:** `site` and `mobile`, the names Foldkit and Expo use. `nameApps` already suffixes clashes.

### 2. Expo plumbing keys on a kind set, not `'expo'`
A shared `EXPO_KINDS = ['expo', 'effect-ui-native']` (with `isExpoKind`) replaces the `'expo'` literals in:
- `hasAndroid`
- the `bunfig.toml` generator
- the editor extensions
- turbo's root inputs
- `releasingApps`
- `androidReleaseProblem`

It is the one place that says "this app is an Expo project". React-specific spots keep `'expo'`: the lint `react` flag, Uniwind and expo-router, since an Effect UI native app has none of them.
- **Rejected: making `effect-ui-native` a flavour of `expo`.** Every expo-router and Uniwind seed would then need a branch.

### 3. Version pins: one commit constant, URL values
`versions.ts` gets `const effectUi = '<sha>'` and a helper that builds `https://pkg.pr.new/Effect-TS/ui/<name>@${effectUi}`. It covers `@effect/ui`, `@effect/ui-devtools`, `@effect/ui-kit` and `@effect/ui-native`.
- Those values go through the catalog like any other pin. URLs already work in a bun catalog: this repo's root catalog does the same for Alchemy.
- `update-versions.ts` looks up only pins that match `NPM_SPEC`, which moves into `versions.ts`, so the URL pins are never sent to npm. A test asserts that the four share the commit and that none matches `NPM_SPEC`.
- When the repo has an Effect UI app, the root `overrides` gains `@effect/ui`. Snapshot peers are `^0.0.0`, and without the override bun may try npm for the peer.
- When it has an `effect-ui` app, the overrides also gain `@effect/ui-kit`, devtools' peer. No app depends on it, so knip has nothing to report; without the override, `bun install` fails with a 404.
- **Rejected: dropping devtools to avoid ui-kit.** The overlay is the parity with Foldkit's devtools, and the override costs one line.
- `AGENTS.md` here gets a rule beside the Alchemy one: move the commit by hand, all four packages at once, then run e2e. pkg.pr.new deletes a snapshot six months after publishing, or once it is a month old and unread for a month.
- The pinned commit is `main` at implementation time, at or after `9a74c82`, the commit the specs were read at.
- **Rejected: waiting for npm.** There is no announced date.
- **Rejected: `@effect/ui@main` URLs.** They are not deterministic, and generated output must be.

### 4. Web app layout mirrors the upstream examples
- **`ssr` (from `examples/domains` and `examples/routing`):**
  - `vite.config.ts` (owned): `tailwindcss()`, then `HtmlServerVite.plugin({ entry: '/src/entry.server.ts', serverOutDir: 'dist/server', origin? })`, then `DevToolsVite.plugin()`, with `build.outDir: 'dist/client'`. `origin` is set only when `domain` is.
  - Seeds:
    - `index.html` with `<!--app-html-->`
    - `src/entry.client.ts` (`HtmlHydrate.hydrate` under `BrowserRouter.layer`, decoding `#state` with a Schema)
    - `src/entry.server.ts` (`layerHttp(App, { routes, document })`, with `prerender` listing `/`, `/about` and the not-found path)
    - `src/routes.ts` (`Route.union` of Home, About and NotFound `/*`)
    - `src/App.ts`, `src/styles.css`, `src/App.story.test.ts`, `src/App.scene.test.ts`, `README.md`
    - `src/server.test.ts`, which imports the built handler as `#server` and checks a known route (200) and an unknown one (404). The app's `test` task depends on its `build`.
  - Owned beside them: `src/server.d.ts`, and the `#server` import condition in the manifest (decision 5), in every `ssr` app, not only on Cloudflare.
- **`spa` (from `examples/counter`):**
  - `vite.config.ts` (owned) with `tailwindcss()` and `DevToolsVite.plugin()`.
  - Seeds: `index.html`, `src/main.ts` (`BrowserHost.mount`), `src/Counter.ts`, the two tests, styles and README.
- **Dependencies:**
  - `@effect/ui` and `effect`.
  - Dev: `@effect/ui-devtools`, plus `@effect/platform-node`, which `@effect/ui-devtools/node` requires. Also `@effect/vitest`, `vite`, `tailwindcss`, `@tailwindcss/vite`, and `happy-dom` only if a seed test needs it (upstream runs Story and Scene in Node).
  - Devtools are kept for parity with Foldkit's overlay. `@effect/ui-kit` is left out, as `@foldkit/ui` is.
- **tsconfig:** DOM libs, with `@effect/ui/html/HtmlServerViteDocument` in `types` for `ssr`.
- **Stylesheet:** imported from the client entry, as Foldkit's is, not linked from `index.html`: knip and the theme's dependency check trace it only from code.
- **knip:** knip reads neither `index.html` nor the plugin's configured entry, so the entries are `src/entry.client.ts` and `src/entry.server.ts` (`src/main.ts` for `spa`), plus `src/worker.ts` on Cloudflare. `@effect/platform-node` becomes an unseen dependency with its reason, as `@foldkit/devtools` is. `#server` is listed in `ignoreUnresolved`, since it resolves only after a build.
- **Lint flags:** `web` on, and `effectUi` (decision 10).
- **Rejected: one seed set for both renderings.** Foldkit keeps two for the same reason: a SPA has no server entry, route parsing or hydration.

### 5. Cloudflare SSR: a Worker over the build's handler, typed by an import condition
`Cloudflare.Website.StaticSite` runs `bun run build`, serves `dist/client`, and puts `main: 'src/worker.ts'` in front.
- `src/worker.ts` is owned and only generated on Cloudflare: `export default { fetch: (request) => handler(request) }`, with `handler` imported from `#server`. A `main` with no inline implementation is an external Worker to alchemy, so it bundles as a plain module.
- The app's `package.json` `imports` maps `#server` to `{ types: './src/server.d.ts', default: './dist/server/index.js' }`. `src/server.d.ts` is owned and declares `handler`'s signature. Both are in every `ssr` app, since its handler test uses them too.
- The typecheck therefore passes before any build, and the bundler takes the built file.
- Cloudflare's assets-first routing serves prerendered pages and assets. Everything else reaches the handler, which renders known routes and answers 404 for unknown ones.
- The Worker runs with `nodejs_compat`, which workerd has turned on by default since 2026-08-04 (and alchemy adds for earlier dates). The Stack doesn't set the flag: workerd warns when a default flag is set.
- **`spa` on Cloudflare:** the same `StaticSite` with no `main`, `outdir: 'dist'` and `notFoundHandling: 'single-page-application'`.
- **Domain:** the existing `host()` helper and `bindsDomain`, widened to `effect-ui`.
- `StaticSite` builds with the app's own command, so a repo whose only websites are Effect UI apps doesn't get `@alchemy.run/frontend-frameworks`.
- **Rejected: `Cloudflare.Website.Vite`.** It drives the Cloudflare Vite plugin, which owns the SSR environment that `HtmlServerVite` also configures.
- **Rejected: making typecheck depend on build.** It couples tasks and slows every check.
- Proven without deploying: the handler runs in Node (the seed's handler test), and `src/worker.ts`, bundled with rolldown and alchemy's workerd plugins, serves `/`, `/about` (200) and `/nope` (404) in a local workerd. The fallback under Risks was not needed.

### 6. AWS: static only
`AWS.Website.StaticSite` builds the app and uploads `dist/client` (`ssr`) or `dist` (`spa`), with a comment that on-demand rendering is not wired on AWS.
- This matches the current split: a Foldkit domain on AWS is hand-written too.
- **Rejected: a Lambda over the handler.** No adopter needs it yet, and it would be a second server runtime to prove.

### 7. Native app layout mirrors `examples/native`, on shoemaker's Expo conventions
- **Owned:**
  - `metro.config.ts`: `NativeMetro.withEffectUi(getDefaultConfig(__dirname))`. It uses `__dirname` like the Expo generator, since Expo compiles TS Metro configs to CommonJS.
  - `tsconfig.json`: extends `expo/tsconfig.base` with shoemaker's strictness flags, and `types: ['node', '@effect/ui-native/assets']`.
  - `vitest.config.mts`: with `NativeVitest.plugin()`. `vitestConfig` gains a `plugins` option.
  - `package.json`: `main: 'src/main.ts'`, `module: false`, and scripts `dev: 'expo start --dev-client'`, `ios: 'expo run:ios'`, `android: 'expo run:android'`.
- **Seeds:**
  - `app.config.ts`: name, slug, `scheme` set to the app name, `updates.enabled: false`, and `withAndroidRelease` when releasing, as in the Expo seed.
  - `src/main.ts`: `NativeApp.register`, with `NativeRouter.layer({ prefixes: ['<name>://'] })`.
  - `src/routes.ts`, `src/App.ts`: a `Stack` over Home and About.
  - `src/Home.ts`: the counter, and an About button whose message runs `Router.push(AppRoute, AppRoute.About())`.
  - `src/About.ts`: a Back button running `Router.Back`.
  - `src/styles.ts`: the shared style objects.
  - `test/Home.story.test.ts` (the counter, and that About pushes `Router.Push`), `test/Home.scene.test.ts` (what the screen shows, from the initial and a given Model), `README.md`.
  - `app.config.ts` sets no `userInterfaceStyle`: light is Expo's default, and knip expects `expo-system-ui` whenever the field is set.
- **Rejected: the kit's `Link` on Home, as upstream has it.** `Link` starts a mount whose definition `@effect/ui-native` doesn't export, so a Scene of Home can't acknowledge it and every Scene step throws. A button that pushes through the router navigates the same way and is testable as a message.
- **Rejected: pressing buttons in the Scene.** `Pressable` answers touch sequences through its gesture recognizer, which a Scene doesn't drive. The Story covers what each press does; the Scene covers what the screen shows.
- **Dependencies:**
  - `@effect/ui`, `@effect/ui-native`, `effect`, `expo`, `expo-dev-client`, `react-native`, and `react` (a React Native peer; it never loads).
  - Dev: `@effect/vitest`, `vite` (the pre-bundle), `flow-remove-types`, `sucrase`.
  - knip gets `react`, `expo-dev-client`, `vite`, `flow-remove-types` and `sucrase` as unseen dependencies, each with its reason.
- No `babel.config.cjs`. Upstream needs one only because Metro compiles the workspace's own `@effect/ui` TypeScript, and snapshots ship compiled JS.
- No `global.css` and no theme import. The theme is Tailwind CSS, and native styles here are plain objects.
- `android/` and `ios/` are gitignored: `expo run:*` generates them.
- e2e runs `expo export --platform android` for every Expo project, so each run proves the Vite pre-bundle.
- **Rejected: Expo Go.** Upstream's example and foldkit-native both require a dev client.

### 8. Wizard, agents, adopt, doctor
- **Wizard:** the order becomes `tanstack-start`, `effect-ui`, `foldkit`, `expo`, `effect-ui-native`, `effect-api`, `effect-cli`. Labels: "Effect UI web app", "Foldkit site (legacy)", "Expo mobile app (React)", "Effect UI mobile app".
- **AGENTS.md:** the generator adds an "Effect UI" managed region only when the config has either kind. Bun's isolated linker installs `@effect/ui` under each app, not at the root, so the section names `node_modules/@effect/ui/AGENTS.md` and lists `apps/<name>/node_modules/@effect/ui/AGENTS.md` for each Effect UI app. A repo that adds an Effect UI app later gets the region on its next sync.
- **adopt:** `appKindOf` checks `@effect/ui-native` before `expo`, and `@effect/ui` before the generic Effect checks. `isAppShaped` includes both packages. `appOptionsOf` infers `spa` for `effect-ui` as it does for Foldkit.
- **doctor:** a new `doctor/effect-ui.ts` holds two checks:
  - a Vite config that imports `HtmlServerVite` while `src/entry.server.ts` is missing;
  - a package depending on `@effect/ui-native` whose `metro.config.ts` lacks `withEffectUi`.
  - The Foldkit check keys on `@foldkit/vite-plugin`, so it never fires on Effect UI apps.
  - A Foldkit-only repo and an Expo-only repo are proven unchanged by a fixture of what the CLI generated for them before this change.

### 9. e2e presets
- `web` (Cloudflare, CI previews): adds `{ name: 'site', kind: 'effect-ui', domain: 'sample.dev' }`. This covers `ssr`, domain, the Worker and the theme package.
- `full` (AWS, changesets, nx): adds `{ name: 'app', kind: 'effect-ui', rendering: 'spa' }` and `{ name: 'native', kind: 'effect-ui-native', androidRelease: { package: 'dev.sample.native' } }`.
- The Foldkit and Expo apps stay in `full`, which proves they are untouched.

### 10. An `effectUi` lint flag
`shoemaker-oxlint-config` gains `effectUi`, which the generator turns on when the config has either kind, as it does `web` and `react`.
- It turns `effecttsgo/experimental-api-usage` off: Effect UI marks its whole API experimental until it is on npm, so the rule would flag every line of the starters.
- It lets `unicorn/filename-case` take PascalCase beside kebab-case, for modules named after their component (`App.ts`, `Counter.ts`), as upstream and its guide name them.
- It is a global block, like the other flags, so a repo with an Effect UI app accepts both everywhere.
- **Rejected: scoping it to the apps' folders.** Each package lints itself with the root config, and the flag blocks are global; per-folder globs would be the first of their kind.
- **Rejected: kebab-case seeds.** The guide every agent reads names files after components.

### 11. Two releasing apps and jscpd
Each app with `androidRelease` gets the same owned `android-release.ts`, so two of them, of either Expo kind, are a clone at jscpd's 0% threshold. The `full` preset, with an `expo` and an `effect-ui-native` app, is the first to have two. When a repo has more than one releasing app, `.jscpd.json` ignores each app's helper by path. Repos with one or none keep their config byte for byte.

## Risks / Trade-offs

- [Effect UI is weeks old and its API moves daily; a pin bump can break the seeds] → The pin moves only by hand, and e2e generates, builds and tests every seed on each bump. Seeds are seeds, so existing repos are never broken by sync.
- [pkg.pr.new may not keep old snapshots forever, as Alchemy previews expire] → The lockfile records integrity, and a vanished snapshot fails `bun install` loudly. The AGENTS.md rule says to re-pin all three packages to a newer commit together. Before relying on it, check how long pkg.pr.new keeps a snapshot.
- [bun may resolve the `^0.0.0` peer of a URL dependency differently from pnpm] → The root override (Decision 3). The first task group installs a sample before any other work.
- [The `HtmlServerVite` handler may not run on workerd (Node built-ins, file reads)] → Resolved: the bundled Worker served pages in a local workerd (decision 5). Had it failed, Cloudflare `ssr` would have deployed the prerendered build statically, like AWS.
- [A dependency that imports `react-native` pulls React back into the native bundle] → The native README seed says so and links upstream's check. The starter imports nothing that does.
- [iOS can't be built on this machine] → The same as Expo today: typecheck and Node tests only, and APKs only in the release workflow.
- [Two Expo-project kinds in one repo share one Android dev shell and one `bunfig.toml`] → They already would with two `expo` apps. `EXPO_KINDS` keeps that path single.

## Migration Plan

- Additive. No existing config changes meaning, and sync of a repo without the new kinds produces no diff, except `.jscpd.json` in a repo with two releasing apps (decision 11). Unit tests assert that for Foldkit and Expo samples.
- The changeset (`patch`, for `shoemaker` and `shoemaker-oxlint-config`) describes the two kinds, the snapshot pin, the lint flag and the jscpd exception. It has no agent steps, since nothing existing moves.
- Rollback: revert. No repo depends on the kinds until it opts in.

## Open Questions

- Whether a `bun run update:effect-ui` script should move the commit to `main`'s head and run e2e. Hand edits are enough until the commit moves often.
- Whether to offer Alchemy a `Website.EffectUi` once the Worker wrapper has run in a real deploy.
