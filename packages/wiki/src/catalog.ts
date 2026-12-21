import { Array, Option, pipe, String } from 'effect';

import { isHome, navigationOf, type Page, WIKI_DIR } from './pages.ts';

/** The catalog's file, relative to the repo root. */
export const CATALOG_FILE = `${WIKI_DIR}/llms.txt`;

const entry = (page: Page) =>
  `- [${page.frontmatter.title}](${page.address}): ${page.frontmatter.description}`;

/**
 * `wiki/llms.txt`: the home page's title and description, then one line per
 * page, grouped and ordered as the sidebar. Made from frontmatter alone, so
 * the same pages always make the same bytes.
 */
export const catalogOf = (pages: ReadonlyArray<Page>) => {
  const home = Array.findFirst(pages, isHome);

  const head = Option.match(home, {
    onNone: () => ['# Wiki', ''],
    onSome: (page) => [
      `# ${page.frontmatter.title}`,
      '',
      `> ${page.frontmatter.description}`,
      '',
      entry(page),
      '',
    ],
  });

  const groups = Array.flatMap(navigationOf(pages), (group) => [
    ...pipe(
      group.name,
      Option.match({
        onNone: () => [],
        onSome: () => [`## ${group.label}`, ''],
      }),
    ),
    ...Array.map(group.pages, entry),
    '',
  ]);

  return `${String.trimEnd(Array.join([...head, ...groups], '\n'))}\n`;
};
