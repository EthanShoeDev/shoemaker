import { Schema, String } from 'effect';
import { Markdown } from 'effect/ui/html';

/** One highlighted run of a code line: its text and inline style. */
export const Token = Schema.Struct({
  content: Schema.String,
  style: Schema.Record(Schema.String, Schema.String),
});

/**
 * Each highlighted code block's lines of tokens, by `codeKey`. A block whose
 * language Shiki doesn't know has no entry and renders as plain text.
 */
export const Highlighted = Schema.Record(
  Schema.String,
  Token.pipe(Schema.Array, Schema.Array),
);

export type Highlighted = typeof Highlighted.Type;

/** Names a code block by its language and text, as `Highlighted` keys it. */
export const codeKey = (language: string, value: string) =>
  `${language}\u0000${value}`;

/** A page as the site renders it: its document and its highlighted code. */
export const LoadedPage = Schema.Struct({
  document: Markdown.Document,
  highlighted: Highlighted,
});

export type LoadedPage = typeof LoadedPage.Type;

/** What a compiled `.md` module exports, and the build adds. */
export interface PageModule {
  readonly default: Markdown.DocumentEncoded;
  readonly highlighted: Highlighted;
}

export interface HeadingMeta {
  readonly level: number;
  readonly text: string;
  readonly slug: string;
}

/** A page's frontmatter and headings, known without loading the page. */
export interface PageMeta {
  readonly address: string;
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly headings: ReadonlyArray<HeadingMeta>;
}

export interface NavGroupMeta {
  /** Empty for the top-level pages. */
  readonly label: string;
  readonly pages: ReadonlyArray<{
    readonly address: string;
    readonly label: string;
  }>;
}

/**
 * Everything the site knows at build time: the home page's title and
 * description, every page's metadata, the sidebar, where thread references
 * link, and how to load a page.
 */
export interface SiteData {
  readonly title: string;
  readonly description: string;
  readonly pages: ReadonlyArray<PageMeta>;
  readonly navigation: ReadonlyArray<NavGroupMeta>;
  readonly boardUrl: string | undefined;
  readonly load: (address: string) => Promise<PageModule> | undefined;
}

/** Where the built-in writing guide is served. */
export const GUIDE_ADDRESS = '/wiki/guide/';

/**
 * The site's URL for a page address: the router serves `/plans/caching`, and
 * `/plans/caching/` redirects there.
 */
export const sitePath = (address: string) =>
  address === '/' ? address : String.replace(/\/$/u, '')(address);
