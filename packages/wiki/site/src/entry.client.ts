import { Effect, Layer, Schema } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { Component, Router } from 'effect/ui';
import { BrowserRouter, HtmlHydrate } from 'effect/ui/html';
import config from 'virtual:wiki/config';
import { site } from 'virtual:wiki/site';

import { makeApp } from './app.ts';
import { layerCommands } from './browser.ts';
import { SiteRoute } from './routes.ts';

import './styles.css';

const App = makeApp(site, config).App.pipe(Component.provide(layerCommands));

// The server leaves the state it rendered with in #state.
const ServerState = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Unknown),
);

// Adopts the prerendered page instead of rebuilding it.
const Main = Layer.unwrap(
  Effect.gen(function* () {
    const container = yield* Effect.fromNullishOr(
      document.querySelector('#app'),
    );

    const state = yield* Schema.decodeEffect(ServerState)(
      document.querySelector('#state')?.textContent ?? '',
    );

    return HtmlHydrate.hydrate(App, Router.props(SiteRoute), container, state);
  }),
).pipe(
  Layer.provide([
    BrowserRouter.layer({ routes: SiteRoute }),
    FetchHttpClient.layer,
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
