import {
  Effect,
  Function,
  Layer,
  Option,
  Record,
  Schema,
  String,
} from 'effect';
import { KeyValueStore } from 'effect/persistence';
import { Command, Component, Router } from 'effect/ui';

import { AppMessage, TabChoices, Theme } from './messages.ts';

/** Where the browser keeps the reader's choices. */
export const THEME_KEY = 'wiki:theme';
const TABS_KEY = 'wiki:tabs';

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

/** Ends a copy's "Copied" after a moment; a newer copy starts the wait again. */
export const ClearCopy = Command.make(
  'shoemaker-wiki/site/src/browser/ClearCopy',
  { args: { key: Schema.String }, mode: 'switch', group: ['key'] },
  ({ key }) =>
    Effect.as(Effect.sleep('2 seconds'), AppMessage.ClearedCopy({ key })),
);

// Browsers that block storage throw on reading `localStorage`.
const layerStorage = KeyValueStore.layerStorage(
  () => globalThis.localStorage,
).pipe(Layer.catchCause(() => KeyValueStore.layerMemory));

export const isTheme = Schema.is(Theme);

const layerPreferences = Layer.mergeAll(
  LoadPreferences.toLayer(
    Effect.map(KeyValueStore.KeyValueStore, (store) =>
      Effect.fn('LoadPreferences')(function* () {
        const theme = yield* store
          .get(THEME_KEY)
          .pipe(Effect.orElseSucceed(() => undefined));

        const tabs = yield* KeyValueStore.toSchemaStore(store, TabChoices)
          .get(TABS_KEY)
          .pipe(Effect.orElseSucceed(Option.none));

        return AppMessage.LoadedPreferences({
          theme: isTheme(theme) ? theme : 'auto',
          tabs: Option.getOrElse(tabs, () => ({})),
        });
      }),
    ),
  ),
  SavePreferences.toLayer(
    Effect.map(KeyValueStore.KeyValueStore, (store) =>
      Effect.fn('SavePreferences')(function* ({ theme, tabs }) {
        const root = globalThis.document.documentElement;

        if (theme === 'auto') delete root.dataset.theme;
        else root.dataset.theme = theme;

        // Full storage forgets the choice; the page still shows it. The theme
        // is a raw string, which the script in index.html reads.
        yield* store.set(THEME_KEY, theme).pipe(Effect.ignore);
        yield* KeyValueStore.toSchemaStore(store, TabChoices)
          .set(TABS_KEY, tabs)
          .pipe(Effect.ignore);
      }),
    ),
  ),
).pipe(Layer.provide(layerStorage));

/** What the app's commands do. None runs while a page is prerendered. */
export const layerCommands = Layer.mergeAll(
  layerPreferences,
  CopyCode.toLayer(({ key, code }) =>
    // A page without clipboard access copies nothing and says nothing.
    Effect.tryPromise({
      try: () => globalThis.navigator.clipboard.writeText(code),
      catch: () => Component.noop,
    }).pipe(
      Effect.match({
        onFailure: Function.identity,
        onSuccess: () => AppMessage.CopiedCode({ key }),
      }),
    ),
  ),
  FollowLink.toLayer(
    Effect.map(
      Router.Router,
      (router) =>
        ({ href }) =>
          router.navigate(href),
    ),
  ),
);

/** The tab choices worth keeping: synced groups only. */
export const keptTabs = (tabs: TabChoices) =>
  Record.filter(tabs, (_label, group) => String.startsWith('sync:')(group));
