import { Array as Arr } from 'effect';

import type { App } from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import {
  owned,
  ownedJson,
  PACKAGE_BUILD_OUTPUT,
  seed,
  workspacePackageJson,
} from '../shared.ts';
import {
  appDir,
  catalogOf,
  forApps,
  mergeContributions,
  toolchainDevDependencies,
  vitestConfig,
} from './common.ts';
import {
  androidRelease,
  androidReleaseReadme,
  apkScript,
} from './expo-release.ts';

// Mirrors Effect UI's `examples/native` at the pinned commit: an Expo
// dev-client app whose entry is Effect UI's, so React Native renders through
// Fabric with no React. `react` is React Native's peer and never loads.
const dependencies = [
  '@effect/ui',
  '@effect/ui-native',
  'effect',
  'expo',
  'expo-dev-client',
  'react',
  'react-native',
];
const devDependencies = [
  ...toolchainDevDependencies,
  '@effect/vitest',
  // NativeMetro's release pre-bundle.
  'vite',
  // NativeVitest strips React Native's Flow and JSX with these.
  'flow-remove-types',
  'sucrase',
];

// Expo compiles TS Metro configs to CommonJS, so `__dirname` (not
// `import.meta`) is what exists at load time.
const metroConfig = `import { NativeMetro } from '@effect/ui-native/node';
import { getDefaultConfig } from 'expo/metro-config';

// A release build (\`expo export\`, or Gradle's release tasks) is pre-bundled
// with Vite, which tree-shakes \`effect\`; in development Metro serves the
// sources, with Fast Refresh.
export default NativeMetro.withEffectUi(
  // oxlint-disable-next-line unicorn/prefer-module -- Expo compiles this file to CommonJS; import.meta would make Node reload it as ESM and fail
  getDefaultConfig(__dirname),
);
`;

// Expo's base config (the `react-native` export condition), with the
// strictness flags shoemaker cares about restated on top, as for an expo app.
// @effect/ui-native/assets declares image imports.
const tsconfig = (dir: string) =>
  ownedJson(`${dir}/tsconfig.json`, {
    extends: 'expo/tsconfig.base',
    compilerOptions: {
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      noImplicitOverride: true,
      noUnusedLocals: true,
      noFallthroughCasesInSwitch: true,
      verbatimModuleSyntax: true,
      allowImportingTsExtensions: true,
      types: ['node', '@effect/ui-native/assets'],
    },
    include: ['**/*.ts', '**/*.mts', '**/*.cts'],
    exclude: [...PACKAGE_BUILD_OUTPUT, 'android', 'ios'],
  });

// With `androidRelease`, android-release.ts sets the version from
// package.json, so the seed leaves it out. The scheme is the app's name, so
// `<name>://about` opens the About screen.
const appConfig = (app: App) => {
  const release = app.androidRelease !== undefined;
  return `import type { ExpoConfig } from 'expo/config';
${release ? "\nimport { withAndroidRelease } from './android-release.ts';\n" : ''}
const config: ExpoConfig = {
  name: '${app.name}',
  slug: '${app.name}',
  scheme: '${app.name}',${release ? '' : "\n  version: '0.0.0',"}
  orientation: 'portrait',
  // OTA updates need expo-updates and an EAS project; turn this on with both.
  updates: { enabled: false },
};
${
  release
    ? `
// Versions the app from package.json and signs Android release builds.
export default withAndroidRelease(config);
`
    : `
export default config;
`
}`;
};

const mainSource = (
  app: App,
) => `// The app's entry, in place of Expo's \`registerRootComponent\`: it mounts \`App\`
// on each surface native starts, with no React in the bundle.
import { RouterStack } from '@effect/ui';
import { NativeApp, NativeRouter } from '@effect/ui-native';
import { Layer } from 'effect';

import { App } from './App.ts';
import { AppRoute } from './routes.ts';

NativeApp.register(
  NativeApp.mount(App, RouterStack.props(AppRoute)).pipe(
    Layer.provide(
      NativeRouter.layer({ routes: AppRoute, prefixes: ['${app.name}://'] }),
    ),
  ),
);
`;

const routesSource = `import { Route } from '@effect/ui';

export const AppRoute = Route.union({
  Home: Route.make('/'),
  About: Route.make('/about'),
});
`;

const stylesSource = `// Plain style objects: native styles are not Tailwind classes.
export const screen = {
  flex: 1,
  paddingTop: 64,
  paddingHorizontal: 24,
  gap: 20,
  backgroundColor: 'white',
} as const;

export const button = {
  backgroundColor: '#111827',
  paddingHorizontal: 20,
  paddingVertical: 12,
  borderRadius: 8,
} as const;

export const label = { color: 'white', fontSize: 18, textAlign: 'center' } as const;
`;

const homeSource = `import { Command, Router, UiSchema } from '@effect/ui';
import { Native } from '@effect/ui-native';
import { Pressable } from '@effect/ui-native/kit';
import { Schema } from 'effect';

import { AppRoute } from './routes.ts';
import { button, label, screen } from './styles.ts';

export const HomeMessage = UiSchema.TaggedEnum({
  ClickedDecrement: {},
  ClickedIncrement: {},
  ClickedReset: {},
  PressedAbout: {},
});

const pressable = (
  h: Native.H<typeof HomeMessage.Type>,
  message: typeof HomeMessage.Type,
  text: string,
) =>
  Pressable(h, { onPress: message })
    .style(button)
    .children(h.text.style(label).children(text));

export const Home = Native.component({
  name: 'Home',
  model: Schema.Struct({ count: Schema.Finite }),
  message: HomeMessage,
}).make({
  init: () => ({ count: 0 }),
  update: {
    ClickedDecrement: ($) => $.evolve({ count: (count) => count - 1 }),
    ClickedIncrement: ($) => $.evolve({ count: (count) => count + 1 }),
    ClickedReset: ($) => $.evolve({ count: 0 }),
    // The Router pushes About over this screen, which keeps its count.
    PressedAbout: ($) =>
      $.run(Router.push(AppRoute, AppRoute.About()).pipe(Command.asNoop)),
  },
  view: (h, model) =>
    h.view.style(screen).children(
      h.text
        .style({ fontSize: 64, fontWeight: 'bold', textAlign: 'center' })
        .children(String(model.count)),
      h.view
        .style({ flexDirection: 'row', justifyContent: 'center', gap: 16 })
        .children(
          pressable(h, HomeMessage.ClickedDecrement(), '-'),
          pressable(h, HomeMessage.ClickedReset(), 'Reset'),
          pressable(h, HomeMessage.ClickedIncrement(), '+'),
        ),
      pressable(h, HomeMessage.PressedAbout(), 'About'),
    ),
});
`;

const aboutSource = `import { Command, Router, UiSchema } from '@effect/ui';
import { Native } from '@effect/ui-native';
import { Pressable } from '@effect/ui-native/kit';
import { Schema } from 'effect';

import { button, label, screen } from './styles.ts';

export const AboutMessage = UiSchema.TaggedEnum({ PressedBack: {} });

// Android Back and the iOS edge swipe go back too.
export const About = Native.component({
  name: 'About',
  model: Schema.Null,
  message: AboutMessage,
}).make({
  init: () => null,
  update: {
    PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
  },
  view: (h) =>
    h.view.style(screen).children(
      h.text.style({ fontSize: 32, fontWeight: 'bold' }).children('About'),
      h.text
        .style({ fontSize: 18 })
        .children('A second screen over the first, which keeps its count.'),
      Pressable(h, { onPress: AboutMessage.PressedBack() })
        .style({ ...button, alignSelf: 'flex-start' })
        .children(h.text.style(label).children('Back')),
    ),
});
`;

const appSource = `import { type Router, RouterStack, UiSchema } from '@effect/ui';
import { Native } from '@effect/ui-native';
import { Stack, StackTransition } from '@effect/ui-native/kit';
import { Schema } from 'effect';

import { About } from './About.ts';
import { Home } from './Home.ts';
import { AppRoute } from './routes.ts';

const AppMessage = UiSchema.TaggedEnum({
  Navigated: { navigation: RouterStack.Navigation(AppRoute) },
});

// The root: the stack of screens the Router has opened.
export const App = Native.component({
  name: 'App',
  props: Schema.Struct({ stack: RouterStack.Stack(AppRoute) }),
  model: RouterStack.Stack(AppRoute),
  message: AppMessage,
}).make({
  init: ($) => $.props.stack,
  update: {
    Navigated: ($, { navigation }) =>
      $.set(RouterStack.follow(AppRoute, $.model, navigation)),
  },
  subscriptions: ({ model }) => [
    RouterStack.subscription(AppRoute, model, (navigation) =>
      AppMessage.Navigated({ navigation }),
    ),
  ],
  view: (h, stack) =>
    Stack(h, {
      entries: stack,
      screen: (s, { route }): Native.NoTextInput<never, Router.Services> =>
        AppRoute.match(route, {
          Home: () => Home(s, { key: 'home' }),
          About: () => About(s, { key: 'about' }),
        }),
      transition: StackTransition.slide(),
    }),
});
`;

const storyTestSource = `import { Router } from '@effect/ui';
import { Story } from '@effect/ui/testing';
import { assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { Home, HomeMessage } from '../src/Home.ts';

describe('Home', () => {
  it.effect('increments, decrements past zero and resets', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(Home, {});
      story.send(HomeMessage.ClickedIncrement());
      assert.strictEqual(story.model.count, 1);
      story
        .send(HomeMessage.ClickedDecrement())
        .send(HomeMessage.ClickedDecrement());
      assert.strictEqual(story.model.count, -1);
      story.send(HomeMessage.ClickedReset());
      assert.strictEqual(story.model.count, 0);
    }),
  );

  it.effect('PressedAbout pushes the About screen', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(Home, {});
      story
        .send(HomeMessage.PressedAbout())
        .expectExact(Router.Push)
        .resolve(Router.Push, 'navigated');
    }),
  );
});
`;

const sceneTestSource = `import { Locator, Scene } from '@effect/ui/testing';
import { describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { Home } from '../src/Home.ts';

// Runs in Node: NativeVitest loads React Native's own modules, no device.
// Presses go through Pressable's touch handling, which the Story tests
// cover as messages; a Scene checks what the screen shows.
describe('Home', () => {
  it.effect('shows the count and its buttons', () =>
    Effect.gen(function* () {
      const scene = yield* Scene.make(Home, {});
      scene
        .expect(Locator.text('0'))
        .toExist()
        .given({ count: 3 })
        .expect(Locator.text('3'))
        .toExist()
        .expect(Locator.text('About'))
        .toExist();
    }),
  );
});
`;

const readme = (ctx: GenContext, app: App) => `# ${ctx.pkg(app.name)}

[Effect UI](https://github.com/Effect-TS/ui) mobile app on
\`@effect/ui-native\`: React Native renders through Fabric with no React.
\`src/main.ts\` registers the app in place of Expo's React entry.

It runs in an Expo development client, not Expo Go. \`bun run android\` (or
\`ios\`) builds and installs the client and starts Metro; after that,
\`bun run dev\` starts Metro alone. The \`android\` and \`ios\` folders are
generated, and not committed.

The app's scheme is \`${app.name}\`, so \`${app.name}://about\` opens the About
screen:

\`\`\`sh
adb shell am start -a android.intent.action.VIEW -d "${app.name}://about"
\`\`\`

Styles are plain objects (\`src/styles.ts\`): this app takes no part in the
repo's Tailwind theme.

A release build is pre-bundled with Vite (\`metro.config.ts\`), which
tree-shakes \`effect\`. A dependency that imports \`react-native\` (rather than
\`@effect/ui-native\`) pulls React back into that bundle: check new
dependencies with upstream's [bundle
check](https://github.com/Effect-TS/ui/tree/main/examples/native#measuring-the-bundle).
${app.androidRelease === undefined ? '' : androidReleaseReadme(ctx, app)}`;

export const effectUiNativeApp = (ctx: GenContext, app: App): Contribution => {
  const dir = appDir(app);
  const base: Contribution = {
    files: [
      workspacePackageJson(ctx, {
        dir,
        name: app.name,
        // Metro and the Expo CLI load this package as CommonJS.
        module: false,
        sharedTsconfig: false,
        scripts: {
          dev: 'expo start --dev-client',
          ios: 'expo run:ios',
          android: 'expo run:android',
          clean: 'rm -rf .expo .turbo',
          ...(app.androidRelease === undefined
            ? {}
            : { 'build:apk': apkScript }),
        },
        dependencies,
        devDependencies,
        extra: { main: 'src/main.ts' },
      }),
      tsconfig(dir),
      vitestConfig(dir, {
        extension: 'mts',
        plugins: [
          {
            imports: "import { NativeVitest } from '@effect/ui-native/node';",
            call: 'NativeVitest.plugin()',
          },
        ],
      }),
      owned(`${dir}/metro.config.ts`, metroConfig),
      seed(`${dir}/app.config.ts`, appConfig(app)),
      seed(`${dir}/src/main.ts`, mainSource(app)),
      seed(`${dir}/src/routes.ts`, routesSource),
      seed(`${dir}/src/styles.ts`, stylesSource),
      seed(`${dir}/src/App.ts`, appSource),
      seed(`${dir}/src/Home.ts`, homeSource),
      seed(`${dir}/src/About.ts`, aboutSource),
      seed(`${dir}/test/Home.story.test.ts`, storyTestSource),
      seed(`${dir}/test/Home.scene.test.ts`, sceneTestSource),
      seed(`${dir}/README.md`, readme(ctx, app)),
    ],
    tasks: Arr.map(['ios', 'android'], (name) => ({
      name,
      package: ctx.pkg(app.name),
      persistent: true,
      cache: false,
    })),
    catalog: catalogOf(dependencies, devDependencies),
    gitignore: ['.expo/', 'expo-env.d.ts', `${dir}/android/`, `${dir}/ios/`],
  };
  return app.androidRelease === undefined
    ? base
    : mergeContributions([base, androidRelease(ctx, app, app.androidRelease)]);
};

export const effectUiNativeGenerator = forApps(
  'effect-ui-native',
  effectUiNativeApp,
);
