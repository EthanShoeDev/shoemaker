# Tasks

## 1. Pin Effect UI and prove the install

- [ ] 1.1 Add `effectUi` (the `main` commit at implementation time, at or after `9a74c82`) and a snapshot-URL helper to `packages/cli/src/versions.ts`, with entries for `@effect/ui`, `@effect/ui-devtools` and `@effect/ui-native` (design decision 3). Add `expo-dev-client`, `flow-remove-types` and `sucrase` at npm versions. Verify with `test/versions.test.ts` cases asserting that the three URLs share one commit, and that `scripts/update-versions.ts --dry-run` leaves them unchanged.
- [ ] 1.2 Write the `@effect/ui` override into the generated root `package.json` (`generators/root/package-json.ts`) when the config has an Effect UI app. Verify with a package-json snapshot with and without one.
- [ ] 1.3 Add a rule to this repo's `AGENTS.md`, next to the Alchemy one: Effect UI is pinned to one pkg.pr.new commit, it is moved by hand for all three packages together, and e2e proves the move. Check how long pkg.pr.new keeps a snapshot, and write the answer into the rule.

## 2. Config and shared kind plumbing

- [ ] 2.1 Add `effect-ui` and `effect-ui-native` to `AppKind` (`config/schema.ts`). Accept `rendering` and `domain` on `foldkit` and `effect-ui`, and `androidRelease` on `expo` and `effect-ui-native`. Update the messages. Add `effect-ui` to `UI_APP_KINDS`, but not `effect-ui-native`. Verify with `test/engine/config.test.ts` cases for each accept and reject scenario in both app specs, and for the theme scenarios.
- [ ] 2.2 Add `EXPO_KINDS` and `isExpoKind`, and switch `hasAndroid`, the `bunfig.toml` generator, the Expo editor extension, the turbo root inputs and `releasingApps` from the `'expo'` literal (design decision 2). Leave the lint `react` flag on `'expo'` only. Verify that existing snapshot tests for Expo repos are unchanged.
- [ ] 2.3 Carry `rendering` for `effect-ui` in `Workspace` (`generators/root/workspaces.ts`). Verify with a workspaces unit test.

## 3. Effect UI web app

- [ ] 3.1 Write `generators/apps/effect-ui.ts` for `spa`: the owned `vite.config.ts`, package manifest, tsconfig and vitest config; seeded `index.html`, `src/main.ts`, `src/Counter.ts`, a Story and a Scene test, `src/styles.css` (via `appStylesheet`) and the README. Write the sources from upstream `examples/counter` at the pinned commit. Register it in `apps/index.ts`. Verify with an `apps.test.ts` snapshot of the file list, and by checking which files are owned and which are seeds.
- [ ] 3.2 Add the `ssr` rendering:
  - the `HtmlServerVite` and `DevToolsVite` vite config, with `origin` only when `domain` is set, and `build.outDir: 'dist/client'`, `serverOutDir: 'dist/server'`
  - `index.html` with `<!--app-html-->`, plus `src/entry.client.ts`, `src/entry.server.ts`, `src/routes.ts`, `src/App.ts`, and Story and Scene tests

  Follow upstream `examples/domains` and `examples/routing`. Verify with snapshots for `ssr` with and without `domain`.
- [ ] 3.3 Wire the root tooling: knip entries (`src/entry.server.ts`, plus `@effect/platform-node` as unseen, with its reason) and the lint `web` flag. Verify with knip and lint-flag snapshots.
- [ ] 3.4 Generate a scratch sample with one `ssr` and one `spa` `effect-ui` app from the packed local packages. Run install, typecheck, lint, test and build. Confirm that `dist/client` holds `index.html`, `about.html` and `404.html` with markup, and that `dist/server/index.js` exists. Add a seed test in the `ssr` app that imports the built handler and asserts that an unlisted known path renders and an unknown path answers 404. This is design decision 5's Node proof.
- [ ] 3.5 Add the `web` preset's `{ name: 'site', kind: 'effect-ui', domain: 'sample.dev' }` to `test/presets.ts`. Verify that `bun run test` (e2e included) passes and that `sync --check` reports no drift.
- [ ] 3.6 Document the `effect-ui` kind in the README apps list, with its rendering and domain options next to Foldkit's. Verify by reading the rendered section.

## 4. Web deploys

- [ ] 4.1 Prove the Cloudflare `ssr` Worker without deploying:
  - Owned `src/worker.ts` and `src/server.d.ts`, and the `#server` import condition in the app manifest.
  - Bundle `src/worker.ts` after a build with alchemy's bundler, or the same tool, targeting workerd with `nodejs_compat`.
  - Verify that typecheck passes before any build and that the bundle builds.
  - If the handler can't target workerd, stop and run `openspec-update-change` with the static fallback from design.md's Risks.
- [ ] 4.2 Map `effect-ui` to `Cloudflare.Website.StaticSite` in `generators/infra/alchemy.ts`:
  - `ssr`: build `command`, `outdir: 'dist/client'`, `main: 'src/worker.ts'`, `nodejs_compat`.
  - `spa`: `outdir: 'dist'`, SPA not-found handling.
  - Widen `bindsDomain` and the domain prop to `effect-ui`.

  Verify with `test/generators/infra/infra.test.ts` snapshots, and by typechecking the generated `alchemy.run.ts` in the e2e sample. Never run `infra:*`.
- [ ] 4.3 Map `effect-ui` to `AWS.Website.StaticSite` for both renderings, with the comment that on-demand rendering is not wired on AWS. Verify with an infra snapshot for an `ssr` app on AWS.
- [ ] 4.4 Add `{ name: 'app', kind: 'effect-ui', rendering: 'spa' }` to the `full` (AWS) preset. Verify that e2e passes.
- [ ] 4.5 Document Effect UI deploys in the README Infra section: the Cloudflare Worker over the handler, AWS static only, and domain per stage. Verify by reading the rendered section.

## 5. Wizard, agents, adopt and doctor for the web kind

- [ ] 5.1 In `commands/init.ts`, order the kinds as in design decision 8, label Foldkit legacy and Expo "(React)", and set default names `site` for `effect-ui` and `mobile` for `effect-ui-native`. Verify with an init test of the kind list and labels, and with `bun run wizard:local`.
- [ ] 5.2 Add the AGENTS.md "Effect UI" section (`generators/root/agents.ts`) when either kind is configured. Verify with agents snapshots with and without an Effect UI app.
- [ ] 5.3 In `adopt/infer.ts`, check `@effect/ui-native` before `expo` and `@effect/ui` after it. Add both to `isAppShaped`, and infer `spa` for `effect-ui` without `src/entry.server.ts`. Verify with `test/adopt/infer.test.ts` fixtures for `ssr`, `spa` and native.
- [ ] 5.4 Add `doctor/effect-ui.ts` with the missing-server-entry check, and register it. Verify with `test/doctor/effect-ui.test.ts`: pass, fail with fix, and a Foldkit app untouched.
- [ ] 5.5 Verify the Foldkit-unaffected requirement: a unit test syncs a Foldkit-only config and asserts byte-identical output against a fixture from before the change.

## 6. Effect UI native app

- [ ] 6.1 Extend `vitestConfig` (`generators/apps/common.ts`) with a `plugins` option. Verify that existing vitest snapshots are unchanged and a new one shows the plugin.
- [ ] 6.2 Write `generators/apps/effect-ui-native.ts` (design decision 7):
  - Owned: `metro.config.ts`, `tsconfig.json`, `vitest.config.mts` with `NativeVitest.plugin()`, and the package manifest with `main: 'src/main.ts'` and the dev-client scripts.
  - Seeds: `app.config.ts` with `scheme` set to the app name, `src/main.ts`, `src/routes.ts`, `src/App.ts`, `src/Home.ts`, `src/About.ts`, Story and Scene tests, and the README.
  - Sources follow upstream `examples/native` at the pinned commit. The README notes the React-in-bundle check.

  Register it, and verify with a file-list snapshot and an owned/seed check.
- [ ] 6.3 Reuse `androidRelease` for the native kind: `withAndroidRelease` in `app.config.ts`, `build:apk`, the release workflow and the signing env. Verify with `test/generators/apps/expo-release.test.ts` cases for an `effect-ui-native` app.
- [ ] 6.4 Add the knip unseen dependencies for the native kind (`react`, `expo-dev-client`, `vite`, `flow-remove-types`, `sucrase`, each with its reason) and its knip entry. Verify with a knip snapshot.
- [ ] 6.5 Add the Metro-wrapper check to `doctor/effect-ui.ts`. Verify with doctor tests for wrapped, unwrapped and plain-Expo apps.
- [ ] 6.6 Add `{ name: 'native', kind: 'effect-ui-native', androidRelease: { package: 'dev.sample.native' } }` to the `full` preset. Verify that e2e passes (typecheck, lint, the Node tests, `sync --check`), and that the sample's `src/` imports no `react`.
- [ ] 6.7 Verify the Expo-unaffected requirement with a byte-identical sync test of an Expo-only config.
- [ ] 6.8 Document the `effect-ui-native` kind in the README apps list: the dev client, deep links, Android releases, and no shared theme. Verify by reading the rendered section.

## 7. Integration and release notes

- [ ] 7.1 Run `bunx turbo run lint:check --filter=shoemaker` and `bunx turbo run test`. Verify that both pass with zero warnings.
- [ ] 7.2 Add a `patch` changeset describing both kinds and the snapshot pin, with no agent steps. Verify with `bunx changeset status`.
- [ ] 7.3 Add ROADMAP entries:
  - "Retire Foldkit": after Effect UI is on npm and one real app has moved, including the admin pages.
  - "Theme tokens for Effect UI native".
  - "Effect UI on macOS" (react-native-macos).

  Verify by reading `openspec/ROADMAP.md`.

## Workflow follow-up

- Archive the change after review, then confirm that `openspec/specs/` holds `effect-ui-app`, `effect-ui-native-app` and `effect-ui-versions`.
