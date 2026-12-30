import { Array, Layer } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { Component } from 'effect/ui';
import { layerHttp } from 'effect/ui/html/HtmlServerHttp';
import { document } from 'virtual:effect/ui/document';
import config from 'virtual:wiki/config';
import { site } from 'virtual:wiki/site';

import { makeApp } from './app.ts';
import { layerCommands } from './browser.ts';
import { sitePath } from './data.ts';
import { addressOfRoute, SiteRoute } from './routes.ts';

const App = makeApp(site, config).App.pipe(Component.provide(layerCommands));

const addresses = new Set(Array.map(site.pages, (page) => page.address));

// In dev, HtmlServerVite renders every page through this Layer; a build
// writes each `prerender` path, and 404.html for an address with no page.
export default layerHttp(App, {
  routes: SiteRoute,
  document,
  // Pages load from the build's own modules, so this is never reached on a
  // healthy build; it bounds a page that fails to load.
  budget: '10 seconds',
  status: (route) => (addresses.has(addressOfRoute(route)) ? 200 : 404),
}).pipe(Layer.provide(FetchHttpClient.layer));

export const prerender = [
  ...Array.map(site.pages, (page) => sitePath(page.address)),
  '/404',
];
