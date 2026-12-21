import {
  Array,
  Context,
  Effect,
  Layer,
  Option,
  Predicate,
  Queue,
  Record,
  Schema,
  Stream,
  String,
} from 'effect';
import { Command, Component } from 'effect/ui';

import {
  AppMessage,
  TabChoices,
  Theme,
  type Theme as ThemeType,
} from './messages.ts';

/** Where the browser keeps the reader's choices. */
export const THEME_KEY = 'wiki:theme';
const TABS_KEY = 'wiki:tabs';

const StoredTabs = Schema.fromJsonString(TabChoices);

/** Reads the reader's stored theme and synced tab choices. */
export class LoadPreferences extends Command.Service<LoadPreferences>()(
  'shoemaker-wiki/site/src/browser/LoadPreferences',
  { success: AppMessage },
) {}

/** Stores the theme and synced tabs, and applies the theme to the page. */
export class SavePreferences extends Command.Service<SavePreferences>()(
  'shoemaker-wiki/site/src/browser/SavePreferences',
  { args: { theme: Theme, tabs: TabChoices } },
) {}

/** Copies a code block's text. */
export class CopyCode extends Command.Service<CopyCode>()(
  'shoemaker-wiki/site/src/browser/CopyCode',
  {
    args: { key: Schema.String, code: Schema.String },
    success: Schema.Union([AppMessage, Component.Noop]),
  },
) {}

/** Opens a search result the way a click on its link would. */
export class FollowLink extends Command.Service<FollowLink>()(
  'shoemaker-wiki/site/src/browser/FollowLink',
  { args: { href: Schema.String } },
) {}

/** Ends a copy's "Copied" after a moment. */
export const ClearCopy = Command.make(
  'shoemaker-wiki/site/src/browser/ClearCopy',
  { args: { key: Schema.String } },
  ({ key }) =>
    Effect.as(Effect.sleep('2 seconds'), AppMessage.ClearedCopy({ key })),
);

/** The heading the reader is at, as they scroll. */
export class ReadingPosition extends Context.Service<
  ReadingPosition,
  {
    /** Each time the first heading in view changes, its slug. */
    readonly follow: (slugs: ReadonlyArray<string>) => Stream.Stream<string>;
  }
>()('shoemaker-wiki/site/src/browser/ReadingPosition') {}

const storage = () =>
  Option.liftThrowable(() => globalThis.localStorage)().pipe(
    Option.filter(Predicate.isNotNullish),
  );

const isTheme = Schema.is(Theme);

const nextFrame = Effect.callback<void>((resume) => {
  globalThis.requestAnimationFrame(() => resume(Effect.void));
});

/** The services in the browser. */
export const layerBrowser = Layer.mergeAll(
  LoadPreferences.toLayer(() =>
    Effect.sync(() => {
      const store = storage();

      const theme = Option.flatMap(store, (local) =>
        Option.fromNullishOr(local.getItem(THEME_KEY)),
      ).pipe(
        Option.filter(isTheme),
        Option.getOrElse((): ThemeType => 'auto'),
      );

      const tabs = Option.flatMap(store, (local) =>
        Option.fromNullishOr(local.getItem(TABS_KEY)),
      ).pipe(
        Option.flatMap(Schema.decodeOption(StoredTabs)),
        Option.getOrElse(() => ({})),
      );

      return AppMessage.LoadedPreferences({ theme, tabs });
    }),
  ),
  SavePreferences.toLayer(
    Effect.fn('SavePreferences')(function* ({ theme, tabs }) {
      const root = globalThis.document.documentElement;

      const stored = yield* Effect.option(
        Schema.encodeEffect(StoredTabs)(tabs),
      );

      if (theme === 'auto') delete root.dataset.theme;
      else root.dataset.theme = theme;

      Option.map(storage(), (local) => {
        local.setItem(THEME_KEY, theme);
        Option.map(stored, (text) => local.setItem(TABS_KEY, text));
      });
    }),
  ),
  CopyCode.toLayer(({ key, code }) =>
    // A page without clipboard access copies nothing and says nothing.
    Effect.promise(() =>
      globalThis.navigator.clipboard
        .writeText(code)
        .then(() => true)
        .catch(() => false),
    ).pipe(
      Effect.map((copied) =>
        copied ? AppMessage.CopiedCode({ key }) : Component.noop,
      ),
    ),
  ),
  FollowLink.toLayer(({ href }) =>
    Effect.sync(() => {
      const link = Array.findFirst(
        globalThis.document.querySelectorAll<HTMLAnchorElement>(
          '[data-search-results] a',
        ),
        (anchor) => anchor.getAttribute('href') === href,
      );

      Option.map(link, (anchor) => anchor.click());
    }),
  ),
  Layer.succeed(ReadingPosition, {
    follow: (slugs) =>
      Stream.callback<string>(
        Effect.fnUntraced(function* (queue) {
          // The page's headings are in the document once its render commits.
          yield* nextFrame;

          const headings = Array.flatMap(slugs, (slug) =>
            Option.toArray(
              Option.fromNullishOr(
                globalThis.document.querySelector(`#${slug}`),
              ),
            ),
          );

          const visible = new Set<string>();

          const observer = new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (entry.isIntersecting) visible.add(entry.target.id);
                else visible.delete(entry.target.id);
              }

              Option.map(
                Array.findFirst(slugs, (slug) => visible.has(slug)),
                (slug) => Queue.offerUnsafe(queue, slug),
              );
            },
            // The band under the header where a heading counts as being read.
            { rootMargin: '-64px 0px -66% 0px' },
          );

          yield* Effect.acquireRelease(
            Effect.sync(() => {
              for (const heading of headings) observer.observe(heading);
            }),
            () => Effect.sync(() => observer.disconnect()),
          );
        }),
      ).pipe(Stream.changes),
  }),
);

/** The services while a page is prerendered: none of them does anything. */
export const layerServer = Layer.mergeAll(
  LoadPreferences.toLayer(() =>
    Effect.succeed(AppMessage.LoadedPreferences({ theme: 'auto', tabs: {} })),
  ),
  SavePreferences.toLayer(() => Effect.void),
  CopyCode.toLayer(() => Effect.succeed(Component.noop)),
  FollowLink.toLayer(() => Effect.void),
  Layer.succeed(ReadingPosition, { follow: () => Stream.empty }),
);

/** The tab choices worth keeping: synced groups only. */
export const keptTabs = (tabs: TabChoices) =>
  Record.filter(tabs, (_label, group) => String.startsWith('sync:')(group));
