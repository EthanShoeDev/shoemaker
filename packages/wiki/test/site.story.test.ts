import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, Option } from 'effect';
import { Story } from 'effect/ui/testing';

import { AppMessage, LoadSearchIndex, makeApp } from '../site/src/app.ts';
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

const atHome = Story.make(AppNoDeps, { route: SiteRoute.Home() });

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
