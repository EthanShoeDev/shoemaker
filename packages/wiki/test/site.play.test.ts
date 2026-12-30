import { assert, layer } from '@effect/vitest';
import { Effect, Layer, Number, Ref } from 'effect';
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http';
import { Component, Router } from 'effect/ui';
import { HtmlLocator, HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

import { LoadPage, LoadSearchIndexLive, makeApp } from '../site/src/app.ts';
import {
  layerCommands,
  LoadPreferences,
  SavePreferences,
} from '../site/src/browser.ts';
import { AppMessage, type TabChoices } from '../site/src/messages.ts';
import { SiteRoute } from '../site/src/routes.ts';
import type { SearchIndex } from '../site/src/search.ts';
import { loadedOf, pageOf, siteOf } from './site-support.ts';

const TABS =
  '::::Tabs{syncKey="pm"}\n:::Tab{label="Bun"}\nbun one\n:::\n:::Tab{label="Nix"}\nnix two\n:::\n::::';

const home = pageOf(
  'index.md',
  `---\ntitle: Home\ndescription: A wiki.\n---\n\n# Home\n\n:::::Aside\n${TABS}\n:::::\n\n${TABS}\n`,
);

const setup = pageOf(
  'setup.md',
  '---\ntitle: Setup\ndescription: Install it.\n---\n\n# Setup\n\nRun it.\n\n```sh\nbun install\n```\n',
);

const INDEX: SearchIndex = [
  { address: '/', title: 'Home', headings: [], text: 'Run the wiki.' },
  { address: '/setup/', title: 'Setup', headings: [], text: 'Run it.' },
];

const { AppNoDeps } = makeApp(siteOf([home, setup]), {});

const pages = LoadPage.toLayer(({ address }) =>
  Effect.succeed(loadedOf(address === '/' ? home : setup)),
);

/** The site with these stored tabs and one answer per fetch of the index. */
const appWith = Effect.fnUntraced(function* (options: {
  readonly tabs?: TabChoices;
  readonly statuses?: ReadonlyArray<number>;
}) {
  const saved = yield* Ref.make<TabChoices>({});
  const fetches = yield* Ref.make(0);

  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make(
      (request) =>
        fetches.pipe(
          Ref.getAndUpdate(Number.increment),
          Effect.map((count) =>
            HttpClientResponse.fromWeb(
              request,
              Response.json(INDEX, {
                status: options.statuses?.[count] ?? 200,
              }),
            ),
          ),
        ),
      // A relative address needs a page to resolve against.
    ).pipe(
      HttpClient.mapRequest(HttpClientRequest.prependUrl('http://wiki.test')),
    ),
  );

  const preferences = Layer.mergeAll(
    LoadPreferences.toLayer(() =>
      Effect.succeed(
        AppMessage.LoadedPreferences({
          theme: 'auto',
          tabs: options.tabs ?? {},
        }),
      ),
    ),
    SavePreferences.toLayer(({ tabs }) => Ref.set(saved, tabs)),
  );

  const app = AppNoDeps.pipe(
    Component.provide(
      Layer.mergeAll(
        pages,
        LoadSearchIndexLive.pipe(Layer.provide(http)),
        layerCommands,
        preferences,
      ),
    ),
  );

  const play = yield* HtmlPlay.make(app, Router.props(SiteRoute));

  return { play, saved, fetches };
});

const searchButton = HtmlLocator.role('button', { name: /^Search/u });
const field = HtmlLocator.role('combobox', { name: 'Search the wiki' });
const option = (name: string) => HtmlLocator.role('option', { name });

const SiteTest = Router.memory({ routes: SiteRoute, url: '/' }).pipe(
  Layer.provideMerge(TestHost.layer()),
);

layer(SiteTest, { buildPerTest: true })('search', (it) => {
  it.effect('arrow keys move through the results and Enter opens one', () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const { play, fetches } = yield* appWith({});
      const before = yield* Ref.get(fetches);
      assert.strictEqual(before, 0);

      yield* play.click(searchButton);
      yield* play.type(field, 'run');
      yield* play
        .expect(option('Home'))
        .toHaveAttribute('data-highlighted', '');
      yield* play.keydown(field, 'ArrowDown');
      yield* play
        .expect(option('Setup'))
        .toHaveAttribute('data-highlighted', '');
      yield* play.keydown(field, 'Enter');

      assert.strictEqual(router.location().url, '/setup');
      assert.isFalse(play.root.model()?.searchOpen);
      const after = yield* Ref.get(fetches);
      assert.strictEqual(after, 1);
    }),
  );

  it.effect('a click opens a result', () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const { play } = yield* appWith({});
      yield* play.click(searchButton);
      yield* play.type(field, 'setup');
      yield* play.click(option('Setup'));

      assert.strictEqual(router.location().url, '/setup');
    }),
  );

  it.effect('a failed index is fetched again when search reopens', () =>
    Effect.gen(function* () {
      const { play } = yield* appWith({ statuses: [503, 200] });
      yield* play.click(searchButton);
      yield* play.type(field, 'setup');
      yield* play
        .expect(HtmlLocator.role('status'))
        .toHaveText('Search is unavailable.');
      yield* play.click('Cancel');
      yield* play.click(searchButton);
      yield* play.expect(option('Setup')).toExist();
    }),
  );
});

layer(SiteTest, { buildPerTest: true })('Tabs', (it) => {
  const chosen = (name: string) =>
    Locator.and(
      HtmlLocator.role('tab', { name }),
      Locator.attr('aria-selected', 'true'),
    );

  it.effect('groups with one syncKey switch together and are kept', () =>
    Effect.gen(function* () {
      const { play, saved } = yield* appWith({});
      yield* play.expect(chosen('Bun')).toHaveCount(2);
      yield* play.click(
        Locator.inside(
          Locator.className('aside-note'),
          HtmlLocator.role('tab', { name: 'Nix' }),
        ),
      );
      yield* play.expect(chosen('Nix')).toHaveCount(2);

      const kept = yield* Ref.get(saved);
      assert.deepStrictEqual(kept, { 'sync:pm': 'Nix' });
    }),
  );

  it.effect('a stored choice opens its tab, and every panel stays', () =>
    Effect.gen(function* () {
      const { play } = yield* appWith({ tabs: { 'sync:pm': 'Nix' } });
      yield* play.expect(chosen('Nix')).toHaveCount(2);
      yield* play.expect(Locator.attr('role', 'tabpanel')).toHaveCount(4);
      yield* play
        .expect(
          Locator.and(Locator.className('tab'), Locator.attr('hidden', '')),
        )
        .toHaveCount(2);
    }),
  );
});

layer(SiteTest, { buildPerTest: true })('copying code', (it) => {
  it.effect('does nothing on a page without clipboard access', () =>
    Effect.gen(function* () {
      assert.isUndefined(globalThis.navigator.clipboard);
      const router = yield* Router.Router;
      const { play } = yield* appWith({});
      yield* router.navigate('/setup');
      yield* play.click(HtmlLocator.role('button', { name: /copy/iu }));
      yield* play.expect(searchButton).toExist();
      assert.isDefined(play.root.model());
    }),
  );
});
