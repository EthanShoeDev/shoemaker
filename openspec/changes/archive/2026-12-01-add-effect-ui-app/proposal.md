# Proposal

## Why

[Effect UI](https://github.com/Effect-TS/ui) (`@effect/ui`) is the Effect team's own frontend framework: The Elm Architecture on Effect, like Foldkit, but each component is a program of its own, and the core is host-agnostic. Several of its examples are ports of Foldkit's, and it is meant to replace Foldkit in Ethan's repos. It also ships an official mobile host, `@effect/ui-native`. That host renders through React Native's Fabric renderer with no React and runs in an Expo app, so one framework covers both web and mobile. Shoemaker can scaffold neither today. A new project starts on Foldkit or React and ports later, or leaves shoemaker's generators behind.

Every Effect UI package is experimental and not on npm. Every commit to its `main` publishes snapshots to `pkg.pr.new`, so a generated app has to pin one commit, as this repo already pins Alchemy previews.

## What Changes

- **A new app kind, `effect-ui`**: a web app on `@effect/ui/html`. It takes the options a Foldkit app takes:
  - `rendering: 'ssr'` (default): `@effect/ui/html/HtmlServerVite` renders through `src/entry.server.ts` in dev, prerenders the paths it lists at build time, and emits a web handler for the paths it doesn't.
  - `rendering: 'spa'`: `BrowserHost.mount` from `index.html` only.
  - `domain`: the origin pages are prerendered on, and the custom domain a Cloudflare deploy binds.
- **A new app kind, `effect-ui-native`**: an iOS and Android app on `@effect/ui-native`, inside an Expo project on the repo's existing Expo SDK and React Native pins.
  - It mounts through `NativeApp.register`, navigates with `NativeRouter` and the kit's `Stack`, and opens deep links on the app's own scheme.
  - Metro is wrapped by `NativeMetro.withEffectUi`, so release builds are pre-bundled by Vite without React.
  - It reuses what an `expo` app already gets: the nix Android toolchain, editor and task wiring, and `androidRelease` (a signed APK per release for Obtainium).
- **The seeds are small and tested.**
  - Web: a counter and two routes (`ssr`) or a counter (`spa`), mirroring the Foldkit seeds.
  - Native: a counter screen and an About screen under the router.
  - Each has a Story test and a Scene test under `@effect/vitest`. The native tests run in Node through `NativeVitest.plugin()`.
- **Version pins point at one Effect UI commit.**
  - `versions.ts` holds a single Effect UI commit and builds each `@effect/ui*` snapshot URL from it.
  - The weekly `update-versions` run neither moves nor looks up URL pins, so they move by hand, as Alchemy's previews do.
  - A generated root `package.json` overrides `@effect/ui` to the same snapshot, so peers on `^0.0.0` can't reach npm. With a web app it also overrides `@effect/ui-kit`, which `@effect/ui-devtools` requires as a peer; no generated app uses ui-kit itself.
- **Web deploys**:
  - Cloudflare: an alchemy `StaticSite` serves the client build, with a generated Worker that hands every other request to the build's web handler (`ssr`) or to the app shell (`spa`).
  - AWS: the prerendered pages and the app shell are served statically, and server rendering stays hand-written, as a Foldkit domain on AWS does.
  - Native apps don't deploy; they release as an `expo` app does.
- **The wizard steers new web apps to Effect UI.** `init` lists `effect-ui` before `foldkit` and calls Foldkit legacy. `effect-ui-native` is listed beside `expo`, and Expo (React) is unchanged. Foldkit stays fully supported: same generator, same doctor checks, same deploys. Nothing about an existing Foldkit or Expo app changes.
- **Agents read Effect UI's own guide.** `@effect/ui` ships its `LLMS.md` as `node_modules/@effect/ui/AGENTS.md`, matched to the installed commit. A generated repo with an Effect UI app points its `AGENTS.md` there, in each app's folder, where bun installs it.
- **Lint accepts Effect UI.** `shoemaker-oxlint-config` gains an `effectUi` flag, on for either kind: Effect UI's experimental API is allowed, and so are PascalCase module names (`App.ts`).
- **`adopt` and `doctor` know both kinds.**
  - `adopt` infers `effect-ui-native` from `@effect/ui-native`, `effect-ui` from `@effect/ui`, and `spa` from a missing server entry.
  - `doctor` catches a server-rendering web app without its server entry, and a native app whose Metro config lacks the Effect UI wrapper.
- **Out of scope:** `@effect/ui-kit` in the starters (it is only pinned as devtools' peer), OpenTUI terminal apps, macOS through react-native-macos, replacing or migrating Foldkit or Expo apps, porting the admin product's Foldkit pages, and sharing theme tokens with native Effect UI apps. The ROADMAP gets entries for retiring Foldkit and for native theme tokens.

## Capabilities

### New Capabilities

- `effect-ui-app`: what shoemaker generates for an Effect UI web app, covering its config options, rendering modes, seeds and tests, deploys, wizard placement next to Foldkit, and `adopt`/`doctor` support.
- `effect-ui-native-app`: what shoemaker generates for an Effect UI mobile app, covering its Expo project, entry and routing, Metro wrapping, tests, Android toolchain and releases, and `adopt`/`doctor` support.
- `effect-ui-versions`: how a generated repo pins Effect UI to one commit and keeps its agents on the guide for that commit. Both kinds share these rules.

### Modified Capabilities

None. `openspec/specs/` is empty, and no in-flight change specifies the Foldkit or Expo app.

## Impact

- **Config**: `AppKind` gains `effect-ui` and `effect-ui-native`.
  - `rendering` and `domain` apply to `foldkit` and `effect-ui`.
  - `androidRelease` applies to `expo` and `effect-ui-native`.
  - `effect-ui` counts toward the shared `theme` package; `effect-ui-native` does not, since it has no Tailwind.
- **Generators**:
  - new `apps/effect-ui.ts` and `apps/effect-ui-native.ts`
  - `apps/index.ts`, `expo-release.ts`
  - root workspaces, knip, lint flags, nix (`hasAndroid`), bunfig and editor extensions
  - the alchemy infra generator (websites and domain binding)
  - jscpd's ignores, for a repo with two apps that ship Android releases
  - the AGENTS.md generator
  - root `package.json` overrides
- **CLI**: `init` (kind order, labels, default names), `adopt` inference, a new doctor check module.
- **Versions**: `versions.ts` gets `@effect/ui`, `@effect/ui-devtools`, `@effect/ui-kit`, `@effect/ui-native`, the commit constant, `expo-dev-client`, `flow-remove-types` and `sucrase`. `scripts/update-versions.ts` skips pins that aren't npm versions. `AGENTS.md` here gets a rule for moving the commit.
- **Lint**: `shoemaker-oxlint-config` gains the `effectUi` flag.
- **Docs**: README (apps list, Effect UI rendering, versions). `openspec/ROADMAP.md`.
- **Tests**: generator, config, adopt and doctor unit tests. The e2e presets gain an `effect-ui` app per rendering and per cloud, plus an `effect-ui-native` app with `androidRelease`. Infra is proven by typecheck and tests only; nothing runs `infra:*`. No e2e builds an APK, as today.
- **Existing repos**: nothing changes until a repo adds an Effect UI app, except that a repo with two apps shipping Android releases keeps their identical release helpers out of jscpd. The changeset is `patch`.
