import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';

import { SiteRoute } from './routes.ts';

/** The reader's theme: `auto` follows the system. */
export const Theme = Schema.Literals(['auto', 'light', 'dark']);

export type Theme = typeof Theme.Type;

/** Each tab group's chosen label, by group. */
export const TabChoices = Schema.Record(Schema.String, Schema.String);

export type TabChoices = typeof TabChoices.Type;

/** A synced tab group's key in `TabChoices`, which the browser keeps. */
export const syncedGroup = (syncKey: string) => `sync:${syncKey}`;

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: SiteRoute },
  ChangedQuery: { value: Schema.String },
  OpenedSearch: {},
  ClosedSearch: {},
  ChoseResult: { href: Schema.String },
  LoadedPreferences: { theme: Theme, tabs: TabChoices },
  ChoseTheme: { theme: Theme },
  ChoseTab: { group: Schema.String, label: Schema.String },
  RequestedCopy: { key: Schema.String, code: Schema.String },
  CopiedCode: { key: Schema.String },
  ClearedCopy: { key: Schema.String },
  ToggledMenu: {},
  ChangedHeading: { slug: Schema.String, onScreen: Schema.Boolean },
});

export type AppMessage = typeof AppMessage.Type;

export const Model = Schema.Struct({
  route: SiteRoute,
  query: Schema.String,
  searchOpen: Schema.Boolean,
  theme: Theme,
  tabs: TabChoices,
  copied: Schema.Array(Schema.String),
  menuOpen: Schema.Boolean,
  /** The headings under the header, where one counts as being read. */
  visible: Schema.Array(Schema.String),
  /** The heading being read, which the contents highlight. */
  reading: Schema.Option(Schema.String),
});

export type Model = typeof Model.Type;
