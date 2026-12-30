import { Array, DateTime, Match, Option, String } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import type { Html } from 'effect/ui/html';
import { Autocomplete, type AutocompleteEvents } from 'effect/ui/kit';

import type { IconName } from '../../src/icons.ts';
import { isTheme } from './browser.ts';
import {
  GUIDE_ADDRESS,
  type NavGroupMeta,
  type PageMeta,
  type SiteData,
  sitePath,
} from './data.ts';
import { AppMessage, type Model, type Theme } from './messages.ts';
import { type Hit, search, type SearchIndex } from './search.ts';
import { icon, isInContents } from './views.ts';

const THEMES: ReadonlyArray<{ readonly theme: Theme; readonly label: string }> =
  [
    { theme: 'auto', label: 'Auto' },
    { theme: 'light', label: 'Light' },
    { theme: 'dark', label: 'Dark' },
  ];

const THEME_ICONS = {
  auto: 'laptop',
  light: 'sun',
  dark: 'moon',
} as const satisfies Record<Theme, IconName>;

export const header = (h: Html.H<AppMessage>, site: SiteData, model: Model) =>
  h.header
    .class(
      'sticky top-0 z-40 border-b border-gray-200 bg-white/85 backdrop-blur dark:border-gray-800 dark:bg-gray-950/85',
    )
    .children(
      h.div.class('flex h-14 items-center gap-3 px-4 lg:px-6').children(
        h.button
          .class(
            'rounded-md p-1.5 text-gray-600 hover:bg-gray-100 lg:hidden dark:text-gray-300 dark:hover:bg-gray-800',
          )
          .attr('type', 'button')
          .attr('aria-label', model.menuOpen ? 'Close menu' : 'Menu')
          .attr('aria-expanded', `${model.menuOpen}`)
          .on('click', AppMessage.ToggledMenu())
          .children(icon(h, model.menuOpen ? 'close' : 'menu', 'size-5')),
        h.a
          .class(
            'home flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white',
          )
          .attr('href', '/')
          .children(
            h.span
              .class(
                'flex size-7 items-center justify-center rounded-lg bg-accent text-white',
              )
              .children(icon(h, 'open-book', 'size-4')),
            site.title,
          ),
        h.div.class('flex flex-1 justify-end sm:justify-center').children(
          h.button
            .class(
              'flex w-full max-w-xs items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-sm text-gray-500 transition hover:border-gray-300 sm:max-w-sm dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:border-gray-700',
            )
            .attr('type', 'button')
            .attr('aria-label', 'Search')
            .on('click', AppMessage.OpenedSearch())
            .children(
              icon(h, 'magnifier', 'size-4'),
              h.span.class('flex-1 text-left').children('Search'),
              h.kbd
                .class(
                  'hidden rounded border border-gray-200 bg-white px-1.5 font-sans text-xs sm:inline dark:border-gray-700 dark:bg-gray-800',
                )
                .children('Ctrl K'),
            ),
        ),
        h.label
          .class('relative flex items-center text-gray-500 dark:text-gray-400')
          .children(
            h.span.class('sr-only').children('Theme'),
            icon(
              h,
              THEME_ICONS[model.theme],
              'pointer-events-none absolute left-2 size-4',
            ),
            h.select
              .class(
                'appearance-none rounded-md border border-gray-200 bg-transparent py-1 pr-2 pl-7 text-sm text-gray-700 hover:border-gray-300 dark:border-gray-800 dark:text-gray-300 dark:hover:border-gray-700',
              )
              .attr('aria-label', 'Theme')
              .value(model.theme)
              .on('change', ({ value }) =>
                isTheme(value)
                  ? AppMessage.ChoseTheme({ theme: value })
                  : undefined,
              )
              .children(
                Array.map(THEMES, ({ theme, label }) =>
                  h.option.key(theme).attr('value', theme).children(label),
                ),
              ),
          ),
      ),
    );

const navLink = (
  h: Html.H<AppMessage>,
  page: NavGroupMeta['pages'][number],
  address: string,
) =>
  h.li.key(page.address).children(
    h.a
      .class(
        'block rounded-md px-3 py-1.5 text-sm transition',
        page.address === address
          ? 'bg-accent/10 font-semibold text-accent-low dark:bg-accent/20 dark:text-accent-high'
          : 'text-gray-700 hover:bg-gray-200/60 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white',
      )
      .attr('href', sitePath(page.address))
      .attr('aria-current', page.address === address ? 'page' : undefined)
      .children(page.label),
  );

export const sidebar = (
  h: Html.H<AppMessage>,
  site: SiteData,
  address: string,
  open: boolean,
) =>
  h.nav
    .class(
      'fixed inset-x-0 top-14 bottom-0 z-30 overflow-y-auto border-r border-gray-200 bg-gray-50 px-4 py-6 lg:sticky lg:block lg:h-[calc(100vh-3.5rem)] lg:w-72 lg:shrink-0 dark:border-gray-800 dark:bg-gray-900',
      open ? 'block' : 'hidden',
    )
    .attr('aria-label', 'Pages')
    .children(
      ...Array.map(site.navigation, (group) =>
        group.label === ''
          ? h.ul
              .key('(top)')
              .class('mb-4 space-y-0.5')
              .children(
                Array.map(group.pages, (page) => navLink(h, page, address)),
              )
          : h.details
              .key(group.label)
              .class('group mb-4')
              .attr('open', '')
              .children(
                h.summary
                  .class(
                    'flex cursor-pointer list-none items-center justify-between px-3 py-1.5 text-sm font-semibold text-gray-900 marker:content-none dark:text-white [&::-webkit-details-marker]:hidden',
                  )
                  .children(
                    group.label,
                    icon(
                      h,
                      'chevron-right',
                      'size-4 text-gray-400 transition group-open:rotate-90',
                    ),
                  ),
                h.ul
                  .class('mt-0.5 space-y-0.5')
                  .children(
                    Array.map(group.pages, (page) => navLink(h, page, address)),
                  ),
              ),
      ),
    );

const tocHeadings = (meta: Option.Option<PageMeta>) =>
  meta.pipe(
    Option.map((page) => Array.filter(page.headings, isInContents)),
    Option.getOrElse(() => []),
  );

/** The slugs the contents list, in page order. */
export const tocSlugs = (meta: Option.Option<PageMeta>) =>
  meta.pipe(
    tocHeadings,
    Array.map((heading) => heading.slug),
  );

const tocList = (
  h: Html.H<AppMessage>,
  meta: Option.Option<PageMeta>,
  reading: Option.Option<string>,
) =>
  h.ul.class('space-y-1.5 text-sm').children(
    ...meta.pipe(
      tocHeadings,
      Array.map((heading) =>
        h.li
          .key(heading.slug)
          .class(heading.level === 3 && 'ps-3')
          .children(
            h.a
              .class(
                'block transition',
                Option.contains(reading, heading.slug)
                  ? 'font-medium text-accent-low dark:text-accent-high'
                  : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white',
              )
              .attr('href', `#${heading.slug}`)
              .attr(
                'aria-current',
                Option.contains(reading, heading.slug) ? 'location' : undefined,
              )
              .children(heading.text),
          ),
      ),
    ),
  );

/** The page's contents beside it on a wide screen. */
export const toc = (
  h: Html.H<AppMessage>,
  meta: Option.Option<PageMeta>,
  reading: Option.Option<string>,
) =>
  tocHeadings(meta).length === 0
    ? null
    : h.nav
        .class(
          'sticky top-24 hidden max-h-[calc(100vh-8rem)] w-56 shrink-0 self-start overflow-y-auto xl:block',
        )
        .attr('aria-label', 'On this page')
        .children(
          h.p
            .class('mb-3 text-sm font-semibold text-gray-900 dark:text-white')
            .children('On this page'),
          tocList(h, meta, reading),
        );

/** The contents folded under the title on a narrow screen. */
export const tocFolded = (
  h: Html.H<AppMessage>,
  meta: Option.Option<PageMeta>,
  reading: Option.Option<string>,
) =>
  tocHeadings(meta).length === 0
    ? null
    : h.details
        .class(
          'group mb-8 rounded-lg border border-gray-200 px-4 py-2 xl:hidden dark:border-gray-800',
        )
        .children(
          h.summary
            .class(
              'flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-gray-900 marker:content-none dark:text-white [&::-webkit-details-marker]:hidden',
            )
            .children(
              'On this page',
              icon(
                h,
                'chevron-down',
                'size-4 text-gray-400 transition group-open:rotate-180',
              ),
            ),
          h.div.class('pt-3 pb-1').children(tocList(h, meta, reading)),
        );

/** `2026-12-21` as `21 December 2026`, the same on the server and in the browser. */
export const longDate = (date: string) =>
  DateTime.formatUtc(DateTime.makeUnsafe(date), {
    locale: 'en-GB',
    dateStyle: 'long',
  });

const pagerLink = (
  h: Html.H<AppMessage>,
  page: NavGroupMeta['pages'][number],
  direction: 'Previous' | 'Next',
) =>
  h.a
    .class(
      'group flex flex-1 flex-col gap-1 rounded-xl border border-gray-200 px-4 py-3 transition hover:border-accent dark:border-gray-800 dark:hover:border-accent',
      direction === 'Next' && 'items-end text-right',
    )
    .attr('href', sitePath(page.address))
    .attr('rel', direction === 'Next' ? 'next' : 'prev')
    .children(
      h.span
        .class('text-xs text-gray-500 dark:text-gray-400')
        .children(direction),
      h.span
        .class(
          'flex items-center gap-2 font-semibold text-gray-900 group-hover:text-accent-low dark:text-white dark:group-hover:text-accent-high',
        )
        .children(
          direction === 'Previous' ? icon(h, 'left-arrow', 'size-4') : null,
          page.label,
          direction === 'Next' ? icon(h, 'right-arrow', 'size-4') : null,
        ),
    );

/** Last updated, previous and next, and the wiki's own links. */
export const pageFooter = (
  h: Html.H<AppMessage>,
  site: SiteData,
  meta: PageMeta,
) => {
  // The sidebar's pages in order: what previous and next step through.
  const sequence = Array.flatMap(site.navigation, (group) => group.pages);

  const at = Array.findFirstIndex(
    sequence,
    (page) => page.address === meta.address,
  );

  const previous = Option.flatMap(at, (index) =>
    index === 0 ? Option.none() : Array.get(sequence, index - 1),
  );

  const next = Option.flatMap(at, (index) => Array.get(sequence, index + 1));

  return h.footer
    .class('mt-16 space-y-6 border-t border-gray-200 pt-6 dark:border-gray-800')
    .children(
      meta.updated === null
        ? null
        : h.p
            .class(
              'last-updated flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400',
            )
            .children(
              icon(h, 'calendar', 'size-4'),
              `Last updated: ${longDate(meta.updated)}`,
            ),
      Option.isNone(previous) && Option.isNone(next)
        ? null
        : h.nav
            .class('flex flex-col gap-4 sm:flex-row')
            .attr('aria-label', 'Previous and next')
            .children(
              Option.match(previous, {
                onNone: () => h.span.class('hidden flex-1 sm:block'),
                onSome: (page) => pagerLink(h, page, 'Previous'),
              }),
              Option.match(next, {
                onNone: () => h.span.class('hidden flex-1 sm:block'),
                onSome: (page) => pagerLink(h, page, 'Next'),
              }),
            ),
      h.p
        .class('flex gap-4 text-sm text-gray-500 dark:text-gray-400')
        .children(
          h.a
            .class('hover:text-gray-900 dark:hover:text-white')
            .attr('href', sitePath(GUIDE_ADDRESS))
            .children('Writing guide'),
          h.a
            .class('hover:text-gray-900 dark:hover:text-white')
            .attr('href', '/llms.txt')
            .children('llms.txt'),
        ),
    );
};

/** The home page's opening: its title and description, large. */
export const hero = (h: Html.H<AppMessage>, site: SiteData) =>
  h.section
    .class(
      'hero relative mb-12 overflow-hidden rounded-2xl border border-gray-200 bg-gradient-to-br from-accent/15 via-transparent to-transparent px-8 py-14 dark:border-gray-800 dark:from-accent/25',
    )
    .children(
      h.h1
        .class(
          'text-4xl font-bold tracking-tight text-gray-900 sm:text-5xl dark:text-white',
        )
        .children(site.title),
      String.isEmpty(site.description)
        ? null
        : h.p
            .class('mt-4 max-w-2xl text-lg text-gray-600 dark:text-gray-300')
            .children(site.description),
    );

const hitView = (h: Html.H<AppMessage>, hit: Hit) => [
  icon(
    h,
    Option.isSome(hit.heading) ? 'list' : 'document',
    'size-4 opacity-70',
  ),
  h.span.class('flex flex-col').children(
    h.strong.class('font-semibold').children(hit.title),
    Option.match(hit.heading, {
      onNone: () => null,
      onSome: (heading) => h.span.class('text-xs opacity-75').children(heading),
    }),
  ),
];

const KBD =
  'rounded border border-gray-200 bg-gray-50 px-1.5 font-sans dark:border-gray-700 dark:bg-gray-800';

/** Search, as a dialog over the page. */
export const searchDialog = (
  h: Html.H<AppMessage>,
  model: Model,
  index: AsyncResult.AsyncResult<SearchIndex, unknown>,
) => {
  const hits = AsyncResult.match(index, {
    onInitial: () => [],
    onFailure: () => [],
    onSuccess: ({ value }) => search(value, model.query),
  });

  const emptyText = String.isEmpty(String.trim(model.query))
    ? 'Type to search the pages.'
    : AsyncResult.match(index, {
        onInitial: () => 'Loading…',
        onFailure: ({ waiting }) =>
          waiting ? 'Loading…' : 'Search is unavailable.',
        onSuccess: () => 'No pages match.',
      });

  return h.dialog
    .class(
      'm-auto mt-[12vh] w-[min(40rem,calc(100%-2rem))] overflow-hidden rounded-2xl border border-gray-200 bg-white p-0 text-gray-700 shadow-2xl backdrop:bg-gray-950/50 backdrop:backdrop-blur-sm dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300',
    )
    .attr('aria-label', 'Search the wiki')
    .modal(model.searchOpen)
    .on('cancel', AppMessage.ClosedSearch())
    .children(
      Autocomplete(h, {
        props: {
          open: false,
          inline: true,
          mode: 'none',
          autoHighlight: 'always',
          value: model.query,
          // A pick only says the item's label, so the label is the address.
          items: Array.map(hits, ({ href }) => ({ value: href, label: href })),
        },
        onEmit: Match.type<AutocompleteEvents>().pipe(
          Match.tag('Updated', ({ value, reason }) =>
            reason === 'item-press'
              ? AppMessage.ChoseResult({ href: value })
              : AppMessage.ChangedQuery({ value }),
          ),
          Match.orElse(() => undefined),
        ),
        view: (autocomplete) =>
          h.div.children(
            h.div
              .class(
                'flex items-center gap-3 border-b border-gray-200 px-4 dark:border-gray-800',
              )
              .children(
                icon(h, 'magnifier', 'size-5 text-gray-400'),
                autocomplete.input(
                  h.input
                    .class(
                      'h-14 flex-1 bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-400 dark:text-white',
                    )
                    .attr('type', 'search')
                    .attr('autofocus', '')
                    .attr('placeholder', 'Search the wiki')
                    .attr('aria-label', 'Search the wiki'),
                ),
                h.button
                  .class(
                    'rounded-md px-2 py-1 text-sm text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800',
                  )
                  .attr('type', 'button')
                  .on('click', AppMessage.ClosedSearch())
                  .children('Cancel'),
              ),
            h.div.class('max-h-[60vh] overflow-y-auto p-2').children(
              autocomplete
                .list(h.div.class('space-y-1').attr('aria-label', 'Results'))
                .children(
                  Array.map(hits, (hit) =>
                    autocomplete
                      .item({
                        element: h.div.class(
                          'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-gray-700 transition data-highlighted:bg-accent data-highlighted:text-white dark:text-gray-300',
                        ),
                        value: hit.href,
                      })
                      .children(hitView(h, hit)),
                  ),
                ),
              autocomplete
                .empty(h.div)
                .children(
                  h.p
                    .class(
                      'px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400',
                    )
                    .children(emptyText),
                ),
            ),
          ),
      }),
      h.div
        .class(
          'flex gap-4 border-t border-gray-200 px-4 py-2 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400',
        )
        .children(
          h.span.children(h.kbd.class(KBD).children('↑ ↓'), ' to move'),
          h.span.children(h.kbd.class(KBD).children('↵'), ' to open'),
          h.span.children(h.kbd.class(KBD).children('esc'), ' to close'),
        ),
    );
};
