# effect-ui-native-app Specification

## Purpose

Defines what shoemaker generates for an Effect UI mobile app (`@effect/ui-native`): an Expo project that renders through React Native's Fabric with no React, its entry, routing and tests, and how it reuses the Android toolchain and releases an `expo` app already has.

## Requirements

### Requirement: Effect UI native is an app kind
`shoemaker.config.ts` SHALL accept apps of kind `effect-ui-native`. `androidRelease` SHALL be accepted on `expo` and `effect-ui-native` apps only, under the same conditions an `expo` app has today (changesets on, GitHub CI). `rendering` and `domain` SHALL be rejected on it.

#### Scenario: A native app with Android releases
- **WHEN** a config lists `{ name: 'mobile', kind: 'effect-ui-native', androidRelease: { package: 'dev.example.mobile' } }` with changesets and GitHub CI
- **THEN** the config decodes and sync generates `apps/mobile`

#### Scenario: Releases on the wrong kind
- **WHEN** a config sets `androidRelease` on an `effect-ui` app
- **THEN** sync fails, and the message says that only an `expo` or `effect-ui-native` app ships Android releases

### Requirement: The app renders without React
A generated `effect-ui-native` app SHALL start from an Effect UI entry that registers the app on every surface native starts, in place of Expo's React entry. The app SHALL import no React components of its own.

#### Scenario: Fresh native app
- **WHEN** a generated `effect-ui-native` app is inspected
- **THEN** its package entry is an Effect UI module that mounts the root component, and no source file imports `react`

### Requirement: Release builds are pre-bundled
The generated Metro config SHALL wrap Expo's config with Effect UI's Metro wrapper, so a release build (`expo export`, or the Gradle release build that `androidRelease` runs) is pre-bundled with tree-shaking, while development serves sources with Fast Refresh.

#### Scenario: Metro config after sync
- **WHEN** sync writes an `effect-ui-native` app
- **THEN** its Metro config passes Expo's default config through Effect UI's wrapper

### Requirement: Screens, navigation and deep links
The starter SHALL have two screens under Effect UI's native router: a counter screen and an About screen, which a button on the first screen pushes through the router. The app's URL scheme SHALL be the app's name, and `<name>://about` SHALL open the About screen. Android Back SHALL return from About to the first screen.

#### Scenario: Deep link
- **WHEN** the installed starter receives `mobile://about`
- **THEN** it shows the About screen

### Requirement: A native starter that passes every check
The starter SHALL have at least one Story test of `update` and one Scene test of a screen, run in Node with no device or simulator. A Story test SHALL cover the navigation to About. In a freshly generated repo, the app's typecheck, lint and tests SHALL pass with no edits, and a release export SHALL bundle through Effect UI's pre-bundle.

#### Scenario: Fresh repo
- **WHEN** a repo with an `effect-ui-native` app is generated, installed and checked
- **THEN** every check the repo defines passes without a simulator, `expo export --platform android` succeeds, and `shoemaker sync --check` reports no drift

### Requirement: Sync keeps the native app's own code
Sync SHALL rewrite the files shoemaker owns for an `effect-ui-native` app (Metro config, test config, package manifest and tsconfig) and SHALL never rewrite its app config, screens, entry, tests or README after the first write.

#### Scenario: Edited screen survives sync
- **WHEN** a developer rewrites the counter screen and runs `shoemaker sync`
- **THEN** the screen keeps the developer's content

### Requirement: Native apps get the Expo toolchain
A repo with an `effect-ui-native` app SHALL get the same repo-level setup an `expo` app causes: the nix Android dev shell, the Bun install settings Metro needs, the Expo editor extension, and `ios` and `android` tasks for the app.

#### Scenario: Android shell
- **WHEN** a repo's only mobile app is `effect-ui-native`
- **THEN** sync writes the `android` nix dev shell, as it does for an `expo` app

### Requirement: Android releases work as for Expo
An `effect-ui-native` app with `androidRelease` SHALL get the same release pipeline an `expo` app gets: version from `package.json`, a signed APK built per changesets release, and a GitHub Release Obtainium can install from. When a repo has more than one app with `androidRelease`, of either kind, the identical release helper each gets SHALL be left out of the duplicate-code check.

#### Scenario: Release workflow
- **WHEN** a repo has an `effect-ui-native` app with `androidRelease` and syncs
- **THEN** the generated release workflow builds and attaches that app's signed APK, as it does for an `expo` app

#### Scenario: Two releasing apps
- **WHEN** a repo has an `expo` app and an `effect-ui-native` app, both with `androidRelease`
- **THEN** the repo's duplicate-code check passes, and still covers every other file of both apps

### Requirement: Expo apps are unaffected
Adding the `effect-ui-native` kind SHALL NOT change any file sync generates for an existing `expo` app, nor any doctor finding about one. The one exception is a repo with more than one app that ships Android releases, whose duplicate-code config gains their release helpers.

#### Scenario: Sync of an Expo repo
- **WHEN** a repo with only an `expo` app syncs with the new shoemaker
- **THEN** sync reports no changes to the Expo app's files

### Requirement: The wizard offers the native kind beside Expo
`shoemaker init` SHALL list `effect-ui-native` next to `expo`, described as an Effect UI mobile app. The `expo` kind's label SHALL mark it as the React one ("Expo mobile app (React)"); the kind and what it generates stay as they are.

#### Scenario: Picking a mobile framework
- **WHEN** a developer runs `shoemaker init` and reaches the app kinds
- **THEN** both the Effect UI mobile app and the Expo mobile app (React) are offered

### Requirement: Native apps stay out of the shared theme
An `effect-ui-native` app SHALL NOT count as a UI app for the shared `theme` package, since its styles are not Tailwind classes. It SHALL NOT import the theme's stylesheets.

#### Scenario: One web app and one native Effect UI app
- **WHEN** a repo has exactly one `effect-ui` app and one `effect-ui-native` app
- **THEN** sync generates no `theme` package

### Requirement: Adopt recognizes Effect UI native apps
`shoemaker adopt` SHALL infer kind `effect-ui-native` for an app that depends on `@effect/ui-native`, ahead of the `expo` kind its `expo` dependency would otherwise suggest.

#### Scenario: Adopting a native app
- **WHEN** `adopt` reads an app that depends on `@effect/ui-native` and `expo`
- **THEN** the inferred config lists it as `kind: 'effect-ui-native'`

### Requirement: Doctor catches an unwrapped Metro config
`shoemaker doctor` SHALL fail, with a fix, for an app that depends on `@effect/ui-native` whose Metro config does not use Effect UI's Metro wrapper.

#### Scenario: Plain Expo Metro config
- **WHEN** an app depends on `@effect/ui-native` and its `metro.config.ts` exports Expo's default config unwrapped
- **THEN** doctor reports that release builds would bundle without the pre-bundle, and the fix names the wrapper
