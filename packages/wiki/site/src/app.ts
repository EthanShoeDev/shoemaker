import { Array, Effect, Layer, Option, Schema, String } from 'effect';
import { HttpClient } from 'effect/http';
import { AsyncResult } from 'effect/reactivity';
import { Command, Component, Head, Query, Router, UiSchema } from 'effect/ui';
import { Html, HtmlHead, Markdown } from 'effect/ui/html';

import type { WikiConfig } from '../../src/config.ts';
import {
  GUIDE_ADDRESS,
  LoadedPage,
  type PageMeta,
  type SiteData,
  sitePath,
} from './data.ts';
import { addressOfRoute, SiteRoute } from './routes.ts';
import { Hit, search, SearchIndex } from './search.ts';
import { pageBlocks } from './views.ts';

/** No page lives at the address. */
export class PageNotFound extends Schema.TaggedError<
  PageNotFound,
  { readonly brand: unique symbol }
>()('shoemaker-wiki/site/src/app/PageNotFound', { address: Schema.String }) {}

/** A page's module failed to load. */
export class PageLoadFailed extends Schema.TaggedError<
  PageLoadFailed,
  { readonly brand: unique symbol }
>()('shoemaker-wiki/site/src/app/PageLoadFailed', { address: Schema.String }) {}

/** Loads a page's compiled document and its highlighted code. */
export class LoadPage extends Query.Service<LoadPage>()(
  'shoemaker-wiki/site/src/app/LoadPage',
  {
    args: { address: Schema.String },
    success: LoadedPage,
    error: Schema.Union([PageNotFound, PageLoadFailed]),
    // A build's pages never change while it is served.
    staleTime: 'Infinity',
  },
) {}

/** The page loader for a site: its pages' modules, by address. */
export const layerLoadPage = (site: SiteData) =>
  LoadPage.toLayer(({ address }) =>
    Option.match(Option.fromNullishOr(site.load(address)), {
      onNone: () => Effect.fail(PageNotFound.make({ address })),
      onSome: (module) =>
        Effect.tryPromise({
          try: () => module,
          catch: () => PageLoadFailed.make({ address }),
        }).pipe(
          Effect.map((loaded) => ({
            document: Markdown.decodeDocument(loaded.default),
            highlighted: loaded.highlighted,
          })),
        ),
    }),
  );

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: SiteRoute },
  ChangedQuery: { value: Schema.String },
  LoadedIndex: { index: SearchIndex },
  FailedIndex: {},
});

export type AppMessage = typeof AppMessage.Type;

/**
 * Fetches the search index the build emits, on the first search, so pages
 * that are only read never download it.
 */
export class LoadSearchIndex extends Command.Service<LoadSearchIndex>()(
  'shoemaker-wiki/site/src/app/LoadSearchIndex',
  { success: AppMessage },
) {}

export const LoadSearchIndexLive = LoadSearchIndex.toLayer(
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    return Effect.fn(
      function* () {
        const response = yield* client.get('/search.json');
        const body = yield* response.json;
        const index = yield* Schema.decodeUnknownEffect(SearchIndex)(body);

        return AppMessage.LoadedIndex({ index });
      },
      Effect.orElseSucceed(() => AppMessage.FailedIndex()),
    );
  }),
);

export const Model = Schema.Struct({
  route: SiteRoute,
  query: Schema.String,
  index: Schema.Option(SearchIndex),
  indexState: Schema.Literals(['Idle', 'Loading', 'Loaded', 'Failed']),
  hits: Schema.Array(Hit),
});

export type Model = typeof Model.Type;

const metaOf = (site: SiteData, address: string) =>
  Array.findFirst(site.pages, (page) => page.address === address);

const hitsOf = (index: Option.Option<SearchIndex>, query: string) =>
  Option.match(index, {
    onNone: () => [],
    onSome: (loaded) => search(loaded, query),
  });

const searchView = <Msg>(
  h: Html.H<Msg>,
  model: Model,
  onInput: (value: string) => Msg,
) =>
  h.div.class('search').children(
    h.input
      .attr('type', 'search')
      .attr('placeholder', 'Search the wiki')
      .attr('aria-label', 'Search the wiki')
      .value(model.query)
      .on('input', ({ value }) => onInput(value)),
    String.isEmpty(String.trim(model.query))
      ? null
      : h.ul.class('results').children(
          ...Option.match(model.index, {
            onNone: () => [
              h.li
                .class('muted')
                .children(
                  model.indexState === 'Failed'
                    ? 'Search is unavailable.'
                    : 'Loading…',
                ),
            ],
            onSome: () =>
              model.hits.length === 0
                ? [h.li.class('muted').children('No pages match.')]
                : Array.map(model.hits, (hit) =>
                    h.li.key(hit.href).children(
                      h.a.attr('href', hit.href).children(
                        h.strong(hit.title),
                        Option.match(hit.heading, {
                          onNone: () => null,
                          onSome: (heading) =>
                            h.span.class('muted').children(` › ${heading}`),
                        }),
                      ),
                    ),
                  ),
          }),
        ),
  );

const sidebarView = <Msg>(h: Html.H<Msg>, site: SiteData, address: string) =>
  h.nav
    .class('sidebar')
    .attr('aria-label', 'Pages')
    .children(
      ...Array.map(site.navigation, (group) =>
        h.section.key(group.label === '' ? '(top)' : group.label).children(
          group.label === '' ? null : h.p.class('group').children(group.label),
          h.ul.children(
            ...Array.map(group.pages, (page) =>
              h.li.key(page.address).children(
                h.a
                  .attr('href', sitePath(page.address))
                  .attr(
                    'aria-current',
                    page.address === address ? 'page' : undefined,
                  )
                  .children(page.label),
              ),
            ),
          ),
        ),
      ),
    );

const tocView = <Msg>(h: Html.H<Msg>, meta: Option.Option<PageMeta>) => {
  const headings = Option.match(meta, {
    onNone: () => [],
    onSome: (page) =>
      Array.filter(
        page.headings,
        (heading) => heading.level === 2 || heading.level === 3,
      ),
  });

  return headings.length === 0
    ? null
    : h.nav
        .class('toc')
        .attr('aria-label', 'On this page')
        .children(
          h.p.class('group').children('On this page'),
          h.ul.children(
            ...Array.map(headings, (heading) =>
              h.li
                .key(heading.slug)
                .class(`level-${heading.level}`)
                .children(
                  h.a.attr('href', `#${heading.slug}`).children(heading.text),
                ),
            ),
          ),
        );
};

/**
 * The wiki's site for one set of pages: a sidebar of groups, the page, its
 * table of contents, and search. `config` is the host's `wiki.config.ts`.
 */
export const makeApp = (site: SiteData, config: WikiConfig) => {
  const AppDef = Html.component({
    name: 'Wiki',
    props: Schema.Struct({ route: SiteRoute }),
    model: Model,
    message: AppMessage,
    queries: {
      page: {
        query: LoadPage,
        args: ({ model }) => ({ address: addressOfRoute(model.route) }),
      },
    },
  });

  const notFound = <Msg>(h: Html.H<Msg>) =>
    h.article
      .class('not-found')
      .children(
        h.h1('Not found'),
        h.p('No page lives at this address.'),
        h.p.children(h.a.attr('href', '/').children('Back to the home page')),
      );

  const AppNoDeps = AppDef.make({
    init: ($) => ({
      route: $.props.route,
      query: '',
      index: Option.none(),
      indexState: 'Idle',
      hits: [],
    }),
    update: {
      ChangedRoute: ($, { route }) => $.evolve({ route, query: '', hits: [] }),
      ChangedQuery: ($, { value }) =>
        $.model.indexState === 'Idle'
          ? $.evolve({ query: value, indexState: 'Loading' }).run(
              LoadSearchIndex.make(),
            )
          : $.evolve({ query: value, hits: hitsOf($.model.index, value) }),
      LoadedIndex: ($, { index }) =>
        $.evolve({
          index: Option.some(index),
          indexState: 'Loaded',
          hits: hitsOf(Option.some(index), $.model.query),
        }),
      FailedIndex: ($) => $.evolve({ indexState: 'Failed' }),
    },
    subscriptions: ({ model }) => [
      Router.subscription(SiteRoute, model.route, (route) =>
        AppMessage.ChangedRoute({ route }),
      ),
    ],
    head: ({ model }) => {
      const address = addressOfRoute(model.route);
      const meta = metaOf(site, address);

      return [
        HtmlHead.lang('en'),
        meta.pipe(
          Option.match({
            onNone: () => `Not found · ${site.title}`,
            onSome: (page) =>
              address === '/' ? site.title : `${page.title} · ${site.title}`,
          }),
          Head.title,
        ),
        HtmlHead.meta({
          name: 'description',
          content: Option.match(meta, {
            onNone: () => site.description,
            onSome: (page) => page.description,
          }),
        }),
      ];
    },
    view: (h, model) => {
      const address = addressOfRoute(model.route);
      const meta = metaOf(site, address);

      return h.div.class('site').children(
        h.header.class('top').children(
          h.a.class('home').attr('href', '/').children(site.title),
          searchView(h, model, (value) => AppMessage.ChangedQuery({ value })),
        ),
        sidebarView(h, site, address),
        h.main.class('page').children(
          AsyncResult.match(h.queries.page, {
            onInitial: () => h.p.class('muted').children('Loading…'),
            onFailure: () => notFound(h),
            onSuccess: ({ value }) =>
              Option.match(meta, {
                onNone: () => notFound(h),
                onSome: (page) =>
                  h.article.class('content').children(
                    pageBlocks(h, value.document, {
                      address,
                      path: page.path,
                      highlighted: value.highlighted,
                      boardUrl: site.boardUrl,
                      config,
                    }),
                  ),
              }),
          }),
        ),
        tocView(h, meta),
        h.footer
          .class('bottom')
          .children(
            h.a.attr('href', sitePath(GUIDE_ADDRESS)).children('Writing guide'),
            ' · ',
            h.a.attr('href', '/llms.txt').children('llms.txt'),
          ),
      );
    },
  });

  return {
    AppNoDeps,
    App: AppNoDeps.pipe(
      Component.provide(
        Layer.mergeAll(layerLoadPage(site), LoadSearchIndexLive),
      ),
    ),
  };
};
