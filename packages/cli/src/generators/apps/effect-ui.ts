import { type App, renderingOf } from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import { deployTarget } from '../infra/target.ts';
import {
  owned,
  packageTsconfig,
  seed,
  workspacePackageJson,
  type WorkspacePackage,
} from '../shared.ts';
import {
  appDir,
  catalogOf,
  forApps,
  toolchainDevDependencies,
  vitestConfig,
} from './common.ts';
import { appStylesheet, themeDependency } from './theme.ts';

// Mirrors Effect UI's own examples: `ssr` follows `examples/domains` and
// `examples/routing` (HtmlServerVite renders through a server entry in dev,
// prerenders the paths it lists and emits a web handler for the rest), `spa`
// follows `examples/counter`. Effect UI ships in `effect`. Both leave out
// effect/ui/kit so the starter has no component library to unpick.
const dependencies = ['effect'];

const devDependencies = [
  ...toolchainDevDependencies,
  '@effect/platform-node',
  '@effect/ui-devtools',
  '@effect/vitest',
  '@tailwindcss/vite',
  'tailwindcss',
  'vite',
];

const spaViteConfig = `import { DevToolsVite } from '@effect/ui-devtools/node';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss(), DevToolsVite.plugin()],
});
`;

// Prerendering requests each page on the site's own origin when it has one,
// so URLs a page builds from its request are the real site's.
const ssrViteConfig = (
  app: App,
) => `import { DevToolsVite } from '@effect/ui-devtools/node';
import * as HtmlServerVite from 'effect/ui/html/HtmlServerVite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    tailwindcss(),
    HtmlServerVite.plugin({
      entry: '/src/entry.server.ts',
      serverOutDir: 'dist/server',${app.domain === undefined ? '' : `\n      origin: 'https://${app.domain}',`}
    }),
    DevToolsVite.plugin(),
  ],
  // The server build goes to dist/server, beside the client's.
  build: { outDir: 'dist/client' },
});
`;

const spaIndexHtml = (app: App) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${app.name}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`;

// The server fills <!--app-html--> with the page, and the head with its
// title; the root component sets <html lang>.
const ssrIndexHtml = `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>
  <body>
    <div id="app"><!--app-html--></div>
    <script type="module" src="/src/entry.client.ts"></script>
  </body>
</html>
`;

// The stylesheet is imported here, not linked from index.html, so Vite and
// knip both trace it from the entry.
const spaMainSource = `import { BrowserHost } from 'effect/ui/html';
import { Effect, Layer } from 'effect';

import { Counter } from './Counter.ts';
import './styles.css';

const Main = Layer.unwrap(
  Effect.fromNullishOr(document.querySelector('#root')).pipe(
    Effect.map((root) => BrowserHost.mount(Counter, {}, root)),
  ),
);

Layer.launch(Main).pipe(Effect.runFork);
`;

const counterSource = `import { Head, UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { Schema } from 'effect';

export const CounterMessage = UiSchema.TaggedEnum({
  ClickedDecrement: {},
  ClickedIncrement: {},
  ClickedReset: {},
});

const buttonClass = 'bg-black px-4 py-2 text-white hover:bg-gray-700';

export const Counter = Html.component({
  name: 'Counter',
  model: Schema.Struct({ count: Schema.Finite }),
  message: CounterMessage,
}).make({
  init: () => ({ count: 0 }),
  update: {
    ClickedDecrement: ($) => $.evolve({ count: (count) => count - 1 }),
    ClickedIncrement: ($) => $.evolve({ count: (count) => count + 1 }),
    ClickedReset: ($) => $.evolve({ count: 0 }),
  },
  head: ({ model }) => [Head.title(\`Counter: \${model.count}\`)],
  view: (h, model) =>
    h.div
      .class('flex min-h-screen flex-col items-center justify-center gap-6 p-6')
      .children(
        h.p.class('text-6xl font-bold').children(String(model.count)),
        h.div.class('flex gap-4').children(
          h.button
            .class(buttonClass)
            .on('click', CounterMessage.ClickedDecrement())
            .children('-'),
          h.button
            .class(buttonClass)
            .on('click', CounterMessage.ClickedReset())
            .children('Reset'),
          h.button
            .class(buttonClass)
            .on('click', CounterMessage.ClickedIncrement())
            .children('+'),
        ),
      ),
});
`;

const counterStorySource = `import { Story } from 'effect/ui/testing';
import { assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { Counter, CounterMessage } from './Counter.ts';

describe('Counter', () => {
  it.effect('increments, decrements past zero and resets', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(Counter, {});
      story.send(CounterMessage.ClickedIncrement());
      assert.strictEqual(story.model.count, 1);
      story
        .send(CounterMessage.ClickedDecrement())
        .send(CounterMessage.ClickedDecrement());
      assert.strictEqual(story.model.count, -1);
      story.send(CounterMessage.ClickedReset());
      assert.strictEqual(story.model.count, 0);
    }),
  );
});
`;

const counterSceneSource = `import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing';
import { Locator } from 'effect/ui/testing';
import { describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { Counter } from './Counter.ts';

describe('Counter', () => {
  it.effect('clicking + shows the next count', () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Counter, {});
      scene
        .expect(Locator.text('0'))
        .toExist()
        .click(HtmlLocator.role('button', { name: '+' }))
        .expect(Locator.text('1'))
        .toExist();
    }),
  );
});
`;

const routesSource = `import { Route } from 'effect/ui';

export const AppRoute = Route.union({
  Home: Route.make('/'),
  About: Route.make('/about'),
  NotFound: Route.make('/*'),
});

export type AppRoute = typeof AppRoute.Type;
`;

const appSource = (
  app: App,
) => `import { Head, Router, UiSchema } from 'effect/ui';
import { Html, HtmlHead } from 'effect/ui/html';
import { Schema } from 'effect';

import { AppRoute } from './routes.ts';

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ClickedIncrement: {},
});

// The root holds the route: the first arrives through props, and every
// later one as a message from the Router.
export const App = Html.component({
  name: 'App',
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute, count: Schema.Finite }),
  message: AppMessage,
}).make({
  init: ($) => ({ route: $.props.route, count: 0 }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    ClickedIncrement: ($) => $.evolve({ count: (count) => count + 1 }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) =>
      AppMessage.ChangedRoute({ route }),
    ),
  ],
  head: ({ model }) => {
    const title = AppRoute.match(model.route, {
      Home: () => 'Home',
      About: () => 'About',
      NotFound: () => 'Not found',
    });

    return [
      Head.title(\`\${title} | ${app.name}\`),
      HtmlHead.lang('en'),
    ];
  },
  view: (h, { route, count }) =>
    h.main
      .class('mx-auto grid min-h-screen max-w-3xl content-center gap-10 p-8')
      .children(
        h.nav.class('flex gap-4').children(
          h.a
            .attr('href', AppRoute.Home.href())
            .class('underline')
            .children('Home'),
          h.a
            .attr('href', AppRoute.About.href())
            .class('underline')
            .children('About'),
        ),
        AppRoute.match(route, {
          Home: () =>
            h.section.class('grid gap-4').children(
              h.h1.class('text-4xl font-bold').children('Home'),
              h.p(
                'This page was rendered during the build and hydrated in place.',
              ),
              h.button
                .class('w-fit bg-black px-4 py-2 text-white hover:bg-gray-700')
                .on('click', AppMessage.ClickedIncrement())
                .children(\`Count: \${count}\`),
            ),
          About: () =>
            h.section.class('grid gap-4').children(
              h.h1.class('text-4xl font-bold').children('About'),
              h.p('The server entry prerendered this page too.'),
            ),
          NotFound: ({ params }) =>
            h.section.class('grid gap-4').children(
              h.h1.class('text-4xl font-bold').children('Not found'),
              h.p(\`Nothing lives at /\${params['*']}.\`),
            ),
        }),
      ),
});
`;

const entryClientSource = `import { Router } from 'effect/ui';
import { BrowserRouter, HtmlHydrate } from 'effect/ui/html';
import { Effect, Layer, Schema } from 'effect';

import { App } from './App.ts';
import { AppRoute } from './routes.ts';
import './styles.css';

// The server leaves the state it rendered with in #state.
const ServerState = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Unknown),
);

// Adopts the markup the server rendered into #app instead of rebuilding it.
const Main = Layer.unwrap(
  Effect.gen(function* () {
    const container = yield* Effect.fromNullishOr(
      document.querySelector('#app'),
    );

    const state = yield* Schema.decodeEffect(ServerState)(
      document.querySelector('#state')?.textContent ?? '',
    );

    return HtmlHydrate.hydrate(App, Router.props(AppRoute), container, state);
  }),
).pipe(Layer.provide(BrowserRouter.layer({ routes: AppRoute })));

Layer.launch(Main).pipe(Effect.runFork);
`;

const entryServerSource = `import { layerHttp } from 'effect/ui/html/HtmlServerHttp';
import { document } from 'virtual:effect/ui/document';

import { App } from './App.ts';
import { AppRoute } from './routes.ts';

// In dev, HtmlServerVite renders every page through this Layer. \`vite build\`
// writes each \`prerender\` path (and 404.html) to dist/client, and emits
// the same router to dist/server as a handler for every other path.
export default layerHttp(App, { routes: AppRoute, document });

export const prerender = [
  AppRoute.Home.href(),
  AppRoute.About.href(),
  AppRoute.NotFound.href({ params: { '*': '404' } }),
];
`;

const serverDeclaration = `// The web handler \`vite build\` emits to dist/server/index.js, typed here so
// typecheck runs before any build. Import it as \`#server\`.
import type { Context } from 'effect';

export declare const handler: (
  request: Request,
  context?: Context.Context<never>,
) => Promise<Response>;

export declare const dispose: () => Promise<void>;
`;

const workerSource = `import { handler } from '#server';

// Cloudflare serves the files in dist/client (the prerendered pages and
// assets) first; every other request reaches the build's web handler, which
// renders known routes and answers 404 for the rest.
export default {
  fetch: (request: Request) => handler(request),
};
`;

const appStorySource = `import { Story } from 'effect/ui/testing';
import { assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { App, AppMessage } from './App.ts';
import { AppRoute } from './routes.ts';

describe('App', () => {
  it.effect('ClickedIncrement adds one to the count', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(App, { route: AppRoute.Home() });
      story.send(AppMessage.ClickedIncrement());
      assert.strictEqual(story.model.count, 1);
    }),
  );

  it.effect('ChangedRoute shows the new page', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(App, { route: AppRoute.Home() });
      story.send(AppMessage.ChangedRoute({ route: AppRoute.About() }));
      assert.strictEqual(story.model.route._tag, 'About');
    }),
  );
});
`;

const appSceneSource = `import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing';
import { describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { App } from './App.ts';
import { AppRoute } from './routes.ts';

describe('App', () => {
  it.effect('clicking the counter increments it', () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(App, { route: AppRoute.Home() });
      scene
        .click(HtmlLocator.role('button', { name: 'Count: 0' }))
        .expect(HtmlLocator.role('button', { name: 'Count: 1' }))
        .toExist();
    }),
  );

  it.effect('an unknown path shows the not-found page', () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(App, {
        route: AppRoute.NotFound({ params: { '*': 'nope' } }),
      });

      scene
        .expect(HtmlLocator.role('heading', { name: 'Not found' }))
        .toExist();
    }),
  );
});
`;

// Runs against the build (the test task depends on it): a host serves the
// prerendered files first and hands every other request to this handler.
const serverTestSource = `import { afterAll, assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { dispose, handler } from '#server';

const request = (path: string) =>
  Effect.promise(() => handler(new Request(new URL(path, 'http://localhost'))));

describe('the built web handler', () => {
  afterAll(dispose);

  it.effect('renders a known route on request', () =>
    Effect.gen(function* () {
      const response = yield* request('/about');
      assert.strictEqual(response.status, 200);
      const page = yield* Effect.promise(() => response.text());
      assert.include(page, '<h1');
      assert.include(page, 'About');
    }),
  );

  it.effect('answers an unknown path with the not-found page', () =>
    Effect.gen(function* () {
      const response = yield* request('/nope');
      assert.strictEqual(response.status, 404);
      const page = yield* Effect.promise(() => response.text());
      assert.include(page, 'Not found');
    }),
  );
});
`;

const readme = (ctx: GenContext, app: App) =>
  renderingOf(app) === 'ssr'
    ? `# ${ctx.pkg(app.name)}

[Effect UI](https://github.com/Effect-TS/ui) site. \`vite build\` prerenders the paths \`src/entry.server.ts\` lists into \`dist/client\`, and emits a web handler (\`#server\`, built to \`dist/server\`) that renders every other request. \`bun run dev\` to develop.
`
    : `# ${ctx.pkg(app.name)}

[Effect UI](https://github.com/Effect-TS/ui) single-page app. \`bun run dev\` to develop.
`;

// The Worker in front of the assets, only where Cloudflare deploys the app.
export const hasEffectUiWorker = (ctx: GenContext, app: App) =>
  app.kind === 'effect-ui' &&
  renderingOf(app) === 'ssr' &&
  deployTarget(ctx.config) === 'cloudflare';

const sources = (ctx: GenContext, app: App) => {
  const dir = appDir(app);

  return renderingOf(app) === 'ssr'
    ? [
        owned(`${dir}/vite.config.ts`, ssrViteConfig(app)),
        owned(`${dir}/src/server.d.ts`, serverDeclaration),
        ...(hasEffectUiWorker(ctx, app)
          ? [owned(`${dir}/src/worker.ts`, workerSource)]
          : []),
        seed(`${dir}/index.html`, ssrIndexHtml),
        seed(`${dir}/src/entry.client.ts`, entryClientSource),
        seed(`${dir}/src/entry.server.ts`, entryServerSource),
        seed(`${dir}/src/routes.ts`, routesSource),
        seed(`${dir}/src/App.ts`, appSource(app)),
        seed(`${dir}/src/App.story.test.ts`, appStorySource),
        seed(`${dir}/src/App.scene.test.ts`, appSceneSource),
        seed(`${dir}/src/server.test.ts`, serverTestSource),
      ]
    : [
        owned(`${dir}/vite.config.ts`, spaViteConfig),
        seed(`${dir}/index.html`, spaIndexHtml(app)),
        seed(`${dir}/src/main.ts`, spaMainSource),
        seed(`${dir}/src/Counter.ts`, counterSource),
        seed(`${dir}/src/Counter.story.test.ts`, counterStorySource),
        seed(`${dir}/src/Counter.scene.test.ts`, counterSceneSource),
      ];
};

export const effectUiApp = (ctx: GenContext, app: App): Contribution => {
  const dir = appDir(app);
  const ssr = renderingOf(app) === 'ssr';

  const pkg: WorkspacePackage = {
    dir,
    name: app.name,
    scripts: { dev: 'vite', build: 'vite build', start: 'vite preview' },
    dependencies,
    devDependencies,
    workspaceDependencies: themeDependency(ctx),
  };

  return {
    files: [
      workspacePackageJson(
        ctx,
        ssr
          ? {
              ...pkg,
              // Typed from src/ before a build, loaded from the build after one.
              extra: {
                imports: {
                  '#server': {
                    types: './src/server.d.ts',
                    default: './dist/server/index.js',
                  },
                },
              },
            }
          : pkg,
      ),
      packageTsconfig(dir, {
        compilerOptions: {
          lib: ['ES2024', 'DOM', 'DOM.Iterable'],
          types: [
            'node',
            'vite/client',
            ...(ssr ? ['effect/ui/html/HtmlServerViteDocument'] : []),
          ],
        },
      }),
      vitestConfig(dir, { include: ['src/**/*.test.ts'] }),
      ...sources(ctx, app),
      seed(`${dir}/src/styles.css`, appStylesheet(ctx, 'web')),
      seed(`${dir}/README.md`, readme(ctx, app)),
    ],
    // The handler test reads the build.
    tasks: ssr
      ? [
          {
            name: 'test',
            package: ctx.pkg(app.name),
            dependsOn: ['build'],
            comment: 'src/server.test.ts tests the built web handler.',
          },
        ]
      : [],
    catalog: catalogOf(dependencies, devDependencies),
  };
};

export const effectUiGenerator = forApps('effect-ui', effectUiApp);
