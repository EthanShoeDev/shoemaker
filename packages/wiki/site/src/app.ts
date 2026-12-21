import {
  Array,
  Effect,
  Layer,
  Number,
  Option,
  Record,
  Schema,
  Stream,
} from 'effect';
import { HttpClient } from 'effect/http';
import { AsyncResult } from 'effect/reactivity';
import {
  Command,
  Component,
  Head,
  Query,
  Router,
  Subscription,
} from 'effect/ui';
import {
  Html,
  HtmlCommand,
  HtmlHead,
  HtmlSubscription,
  Markdown,
} from 'effect/ui/html';

import { isHexColor, type WikiConfig } from '../../src/config.ts';
import {
  ClearCopy,
  CopyCode,
  FollowLink,
  keptTabs,
  LoadPreferences,
  ReadingPosition,
  SavePreferences,
} from './browser.ts';
import {
  header,
  hero,
  pageFooter,
  SearchInput,
  searchDialog,
  sidebar,
  toc,
  tocFolded,
  tocSlugs,
} from './chrome.ts';
import { LoadedPage, type SiteData } from './data.ts';
import { AppMessage, Model } from './messages.ts';
import { addressOfRoute, SiteRoute } from './routes.ts';
import { search, SearchIndex } from './search.ts';
import { pageBlocks, PROSE } from './views.ts';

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

/** Loads a page's compiled document, its highlighted code and diagrams. */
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
            diagrams: loaded.diagrams,
          })),
        ),
    }),
  );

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

const metaOf = (site: SiteData, address: string) =>
  Array.findFirst(site.pages, (page) => page.address === address);

const hitsOf = (index: Option.Option<SearchIndex>, query: string) =>
  Option.match(index, {
    onNone: () => [],
    onSome: (loaded) => search(loaded, query),
  });

/**
 * The wiki's site for one set of pages: a header with search and the theme,
 * a sidebar of groups, the page with its contents, and previous and next.
 * `config` is the host's `wiki.config.ts`.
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
      .class('not-found py-16 text-center')
      .children(
        h.p
          .class('text-sm font-semibold text-accent-low dark:text-accent-high')
          .children('404'),
        h.h1
          .class(
            'mt-2 text-4xl font-bold tracking-tight text-gray-900 dark:text-white',
          )
          .children('Not found'),
        h.p
          .class('mt-4 text-gray-600 dark:text-gray-400')
          .children('No page lives at this address.'),
        h.p
          .class('mt-8')
          .children(
            h.a
              .class(
                'rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white',
              )
              .attr('href', '/')
              .children('Back to the home page'),
          ),
      );

  const accent = Option.fromNullishOr(config.theme?.accent).pipe(
    Option.filter(isHexColor),
  );

  const AppNoDeps = AppDef.make({
    init: ($) =>
      $.set({
        route: $.props.route,
        query: '',
        index: Option.none(),
        indexState: 'Idle',
        hits: [],
        searchOpen: false,
        selected: 0,
        theme: 'auto',
        tabs: {},
        copied: [],
        menuOpen: false,
        reading: Option.none(),
      }).run(LoadPreferences.make()),
    update: {
      ChangedRoute: ($, { route }) =>
        $.evolve({
          route,
          query: '',
          hits: [],
          selected: 0,
          searchOpen: false,
          menuOpen: false,
          reading: Option.none(),
        }),
      ChangedQuery: ($, { value }) =>
        $.model.indexState === 'Idle'
          ? $.evolve({ query: value, selected: 0, indexState: 'Loading' }).run(
              LoadSearchIndex.make(),
            )
          : $.evolve({
              query: value,
              selected: 0,
              hits: hitsOf($.model.index, value),
            }),
      LoadedIndex: ($, { index }) =>
        $.evolve({
          index: Option.some(index),
          indexState: 'Loaded',
          hits: hitsOf(Option.some(index), $.model.query),
        }),
      FailedIndex: ($) => $.evolve({ indexState: 'Failed' }),
      OpenedSearch: ($) => {
        const opened = $.evolve({ searchOpen: true }).run(
          HtmlCommand.focus(SearchInput, () => Component.noop),
        );

        return $.model.indexState === 'Idle'
          ? opened.evolve({ indexState: 'Loading' }).run(LoadSearchIndex.make())
          : opened;
      },
      ClosedSearch: ($) => $.evolve({ searchOpen: false }),
      MovedSelection: ($, { by }) =>
        $.evolve({
          selected: Number.clamp($.model.selected + by, {
            minimum: 0,
            maximum: Math.max($.model.hits.length - 1, 0),
          }),
        }),
      ChoseResult: ($) =>
        Option.match(Array.get($.model.hits, $.model.selected), {
          onNone: () => $.model,
          onSome: (hit) => $.run(FollowLink.make({ href: hit.href })),
        }),
      LoadedPreferences: ($, { theme, tabs }) =>
        $.evolve({ theme, tabs: { ...tabs, ...$.model.tabs } }),
      ChoseTheme: ($, { theme }) =>
        $.evolve({ theme }).run(
          SavePreferences.make({ theme, tabs: keptTabs($.model.tabs) }),
        ),
      ChoseTab: ($, { group, label }) => {
        const tabs = { ...$.model.tabs, [group]: label };
        const chosen = $.evolve({ tabs });

        return Record.has(keptTabs(tabs), group)
          ? chosen.run(
              SavePreferences.make({
                theme: $.model.theme,
                tabs: keptTabs(tabs),
              }),
            )
          : chosen;
      },
      // The copy runs as the click's message is handled, while the click
      // still counts as the reader's activation.
      RequestedCopy: ($, { key, code }) => $.run(CopyCode.make({ key, code })),
      CopiedCode: ($, { key }) =>
        $.evolve({
          copied: [
            ...Array.filter($.model.copied, (copied) => copied !== key),
            key,
          ],
        }).run(ClearCopy.make({ key })),
      ClearedCopy: ($, { key }) =>
        $.evolve({
          copied: Array.filter($.model.copied, (copied) => copied !== key),
        }),
      ToggledMenu: ($) => $.evolve({ menuOpen: !$.model.menuOpen }),
      ReadHeading: ($, { slug }) => $.evolve({ reading: Option.some(slug) }),
    },
    subscriptions: ({ model }) => {
      const address = addressOfRoute(model.route);
      const slugs = tocSlugs(metaOf(site, address));

      return [
        Router.subscription(SiteRoute, model.route, (route) =>
          AppMessage.ChangedRoute({ route }),
        ),
        HtmlSubscription.shortcuts([
          {
            key: 'k',
            mod: true,
            whileTyping: true,
            message: AppMessage.OpenedSearch(),
          },
          { key: '/', message: AppMessage.OpenedSearch() },
        ]),
        slugs.length > 0 &&
          Subscription.make('reading', address, () =>
            Stream.unwrap(
              Effect.gen(function* () {
                const position = yield* ReadingPosition;

                return position.follow(slugs);
              }),
            ).pipe(Stream.map((slug) => AppMessage.ReadHeading({ slug }))),
          ),
      ];
    },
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
        ...Option.match(accent, {
          onNone: () => [],
          onSome: (color) => [
            HtmlHead.style(`:root{--wiki-accent:${color}}`, { key: 'accent' }),
          ],
        }),
      ];
    },
    view: (h, model) => {
      const address = addressOfRoute(model.route);
      const meta = metaOf(site, address);
      const isHome = address === '/';

      return h.div.class('site min-h-screen').children(
        header(h, site, model),
        h.div.class('flex').children(
          sidebar(h, site, address, model.menuOpen),
          h.main
            .class('page min-w-0 flex-1 px-5 py-10 sm:px-8 lg:px-12')
            .children(
              h.div.class('mx-auto flex max-w-6xl gap-12').children(
                h.div.class('min-w-0 flex-1').children(
                  AsyncResult.match(h.queries.page, {
                    onInitial: () =>
                      h.p.class('text-gray-500').children('Loading…'),
                    onFailure: () => notFound(h),
                    onSuccess: ({ value }) =>
                      Option.match(meta, {
                        onNone: () => notFound(h),
                        onSome: (page) =>
                          h.div.children(
                            isHome ? hero(h, site) : null,
                            tocFolded(h, meta, model.reading),
                            h.article
                              .class(
                                'content',
                                PROSE,
                                'prose-headings:font-semibold prose-headings:tracking-tight prose-h1:text-4xl',
                                // The hero shows the home page's title.
                                isHome && '[&>h1:first-child]:hidden',
                              )
                              .children(
                                pageBlocks(h, value.document, {
                                  address,
                                  path: page.path,
                                  highlighted: value.highlighted,
                                  diagrams: value.diagrams,
                                  boardUrl: site.boardUrl,
                                  config,
                                  tabs: model.tabs,
                                  copied: model.copied,
                                  onTab: (group, label) =>
                                    AppMessage.ChoseTab({ group, label }),
                                  onCopy: (key, code) =>
                                    AppMessage.RequestedCopy({ key, code }),
                                }),
                              ),
                            pageFooter(h, site, page),
                          ),
                      }),
                  }),
                ),
                toc(h, meta, model.reading),
              ),
            ),
        ),
        searchDialog(h, model),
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
