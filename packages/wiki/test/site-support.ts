import { Array, Schema } from 'effect';

import type { Highlighted, SiteData } from '../site/src/data.ts';
import { defineWiki, directive, type WikiConfig } from '../src/config.ts';
import {
  headingsOf,
  labelOf,
  navigationOf,
  type Page,
  parsePage,
} from '../src/pages.ts';

/** A page parsed from its file under `wiki/` and its Markdown. */
export const pageOf = (path: string, source: string, config: WikiConfig = {}) =>
  parsePage(path, source, config).page;

/** A host config with one island, as a repo's `wiki.config.ts` declares it. */
export const hostConfig = defineWiki({
  directives: {
    Chart: directive(Schema.Struct({ run: Schema.String }), (h, { run }) =>
      h.figure.attr('data-run', run).children(h.figcaption(`Run ${run}`)),
    ),
  },
});

/** Site data for pages, as `virtual:wiki/site` gives it. */
export const siteOf = (
  pages: ReadonlyArray<Page>,
  options: { readonly boardUrl?: string | undefined } = {},
): SiteData => ({
  title: 'Fixture project',
  description: 'A small wiki.',
  pages: Array.map(pages, (page) => ({
    address: page.address,
    path: page.path,
    title: page.frontmatter.title,
    description: page.frontmatter.description,
    headings: headingsOf(page.document),
  })),
  navigation: Array.map(navigationOf(pages), (group) => ({
    label: group.label,
    pages: Array.map(group.pages, (page) => ({
      address: page.address,
      label: labelOf(page),
    })),
  })),
  boardUrl: options.boardUrl,
  load: () => undefined,
});

/** What the page query loads for a page. */
export const loadedOf = (page: Page, highlighted: Highlighted = {}) => ({
  document: page.document,
  highlighted,
});
