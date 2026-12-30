import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Option } from 'effect';
import { Component, Router } from 'effect/ui';
import { Story } from 'effect/ui/testing';

import { makeApp } from '../site/src/app.ts';
import { FollowLink, LoadPreferences } from '../site/src/browser.ts';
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
        .send(
          AppMessage.ChangedRoute({
            route: SiteRoute.Page({ params: { '*': 'setup' } }),
          }),
        )
        .loaded('page', loadedOf(setup));

      assert.strictEqual(story.model.route._tag, 'Page');
      assert.strictEqual(story.model.query, '');
    }),
  );

  it.effect('holds a navigation until its page has loaded', () =>
    Effect.gen(function* () {
      const story = yield* atHome;
      const route = SiteRoute.Home();

      const holds = () =>
        Array.contains(
          AppNoDeps.subscriptions?.(story.model, { route }, story.results) ??
            [],
          Router.unsettled,
        );

      assert.isTrue(holds());
      story.loaded('page', loadedOf(home));
      assert.isFalse(holds());
    }),
  );

  it.effect('a link within the page keeps the headings in view', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(
          AppMessage.ChangedHeading({
            slug: 'fixture-project',
            onScreen: true,
          }),
        )
        .send(AppMessage.ChangedRoute({ route: SiteRoute.Home() }));

      assert.deepStrictEqual(story.model.visible, ['fixture-project']);

      story
        .send(
          AppMessage.ChangedRoute({
            route: SiteRoute.Page({ params: { '*': 'setup' } }),
          }),
        )
        .loaded('page', loadedOf(setup));

      assert.deepStrictEqual(story.model.visible, []);
    }),
  );

  it.effect('a chosen result closes the search and opens its link', () =>
    Effect.gen(function* () {
      const story = yield* atHome;

      story
        .loaded('page', loadedOf(home))
        .send(AppMessage.OpenedSearch())
        .loaded('searchIndex', INDEX)
        .send(AppMessage.ChangedQuery({ value: 'install' }))
        .send(AppMessage.ChoseResult({ href: '/setup#install' }))
        .expectExact(FollowLink.make({ href: '/setup#install' }))
        .resolve(FollowLink, Component.noop);

      assert.isFalse(story.model.searchOpen);
      assert.strictEqual(story.model.query, 'install');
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
});

describe('search', () => {
  it('a word only in a heading links to that heading', () => {
    const [first] = search(INDEX, 'sharding');

    assert.strictEqual(first?.address, '/plans/caching/');
    assert.deepStrictEqual(first?.heading, Option.some('Sharding'));
    assert.strictEqual(first?.href, '/plans/caching#sharding');
  });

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
