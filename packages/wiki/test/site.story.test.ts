import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Option } from 'effect';
import { Component } from 'effect/ui';
import { HtmlCommand } from 'effect/ui/html';
import { Story } from 'effect/ui/testing';

import { LoadSearchIndex, makeApp } from '../site/src/app.ts';
import { FollowLink, LoadPreferences } from '../site/src/browser.ts';
import { SearchInput } from '../site/src/chrome.ts';
import { AppMessage } from '../site/src/messages.ts';
import { SiteRoute } from '../site/src/routes.ts';
import { search, type SearchIndex } from '../site/src/search.ts';
import { loadedOf, pageOf, siteOf } from './site-support.ts';

const home = pageOf(
  'index.md',
  '---\ntitle: Fixture project\ndescription: A small wiki.\n---\n\n# Fixture project\n\nIt trains models.\n',
);

const setup = pageOf(
  'setup.md',
  '---\ntitle: Setup\ndescription: Install it.\n---\n\n# Setup\n\n## Install\n\nRun it.\n',
);

const { AppNoDeps } = makeApp(siteOf([home, setup]), {});

const INDEX: SearchIndex = [
  {
    address: '/',
    title: 'Fixture project',
    headings: [{ text: 'Fixture project', slug: 'fixture-project' }],
    text: 'Fixture project It trains models and caches shards between runs.',
  },
  {
    address: '/plans/caching/',
    title: 'Caching plan',
    headings: [
      { text: 'Caching plan', slug: 'caching-plan' },
      { text: 'Sharding', slug: 'sharding' },
    ],
    text: 'Caching plan Datasets are cached per run.',
  },
  {
    address: '/setup/',
    title: 'Setup',
    headings: [{ text: 'Install', slug: 'install' }],
    text: 'Setup Install Run it.',
  },
];

const atHome = Effect.map(
  Story.make(AppNoDeps, { route: SiteRoute.Home() }),
  (story) =>
    story.resolve(
      LoadPreferences,
      AppMessage.LoadedPreferences({ theme: 'auto', tabs: {} }),
    ),
);

describe('the site', () => {
  it.effect('a changed route shows that page and clears the search', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.ChangedQuery({ value: 'inst' }))
        .expectExact(LoadSearchIndex.make())
        .resolve(LoadSearchIndex, AppMessage.LoadedIndex({ index: INDEX }))
        .send(
          AppMessage.ChangedRoute({
            route: SiteRoute.Page({ params: { '*': 'setup' } }),
          }),
        )
        .loaded('page', loadedOf(setup));

      assert.strictEqual(story.model.route._tag, 'Page');
      assert.strictEqual(story.model.query, '');
      assert.deepStrictEqual(story.model.hits, []);
    }),
  );

  it.effect('the first search loads the index once', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.ChangedQuery({ value: 's' }))
        .expectExact(LoadSearchIndex.make())
        .resolve(LoadSearchIndex, AppMessage.LoadedIndex({ index: INDEX }))
        .send(AppMessage.ChangedQuery({ value: 'setup' }))
        .expectNone();

      assert.strictEqual(story.model.indexState, 'Loaded');
      assert.strictEqual(story.model.hits[0]?.address, '/setup/');
    }),
  );

  it.effect('a word only in a heading ranks that page and heading first', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.ChangedQuery({ value: 'sharding' }))
        .expectExact(LoadSearchIndex.make())
        .resolve(LoadSearchIndex, AppMessage.LoadedIndex({ index: INDEX }));

      const [first] = story.model.hits;

      assert.strictEqual(first?.address, '/plans/caching/');
      assert.deepStrictEqual(first?.heading, Option.some('Sharding'));
      assert.strictEqual(first?.href, '/plans/caching#sharding');
    }),
  );

  it.effect('opening search shows the dialog and loads the index once', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.OpenedSearch())
        .expectHas(LoadSearchIndex.make())
        .resolve(HtmlCommand.Focus, { found: true })
        .resolve(LoadSearchIndex, AppMessage.LoadedIndex({ index: INDEX }));

      assert.isTrue(story.model.searchOpen);
      assert.strictEqual(story.model.indexState, 'Loaded');

      story
        .send(AppMessage.ClosedSearch())
        .send(AppMessage.OpenedSearch())
        .expectExact(HtmlCommand.Focus.make({ ref: SearchInput }))
        .resolve(HtmlCommand.Focus, { found: true });

      assert.isTrue(story.model.searchOpen);
    }),
  );

  it.effect('arrow keys move through the results and Enter opens one', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.ChangedQuery({ value: 'cache' }))
        .expectExact(LoadSearchIndex.make())
        .resolve(LoadSearchIndex, AppMessage.LoadedIndex({ index: INDEX }))
        .send(AppMessage.MovedSelection({ by: 1 }))
        .send(AppMessage.MovedSelection({ by: 1 }));

      assert.strictEqual(story.model.selected, 1);

      story
        .send(AppMessage.MovedSelection({ by: -5 }))
        .send(AppMessage.ChoseResult())
        .expectExact(FollowLink.make({ href: '/plans/caching' }))
        .resolve(FollowLink, Component.noop);
    }),
  );

  it.effect('a new route closes the search dialog and the menu', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.ToggledMenu())
        .send(AppMessage.ChangedRoute({ route: SiteRoute.Home() }));

      assert.isFalse(story.model.searchOpen);
      assert.isFalse(story.model.menuOpen);
    }),
  );

  it.effect('a failed index load says search is unavailable', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.ChangedQuery({ value: 'x' }))
        .expectExact(LoadSearchIndex.make())
        .resolve(LoadSearchIndex, AppMessage.FailedIndex());

      assert.strictEqual(story.model.indexState, 'Failed');
    }),
  );
});

describe('search', () => {
  it('ranks a title over a heading over the text', () => {
    const hits = search(INDEX, 'cache');

    assert.deepStrictEqual(
      Array.map(hits, (hit) => hit.address),
      ['/plans/caching/', '/'],
    );
  });

  it('needs every word', () => {
    assert.deepStrictEqual(search(INDEX, 'install nowhere'), []);
    assert.strictEqual(search(INDEX, 'install run')[0]?.address, '/setup/');
  });

  it('finds nothing for an empty query', () => {
    assert.deepStrictEqual(search(INDEX, '   '), []);
  });
});
