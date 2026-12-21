import {
  Array,
  Match,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Result,
  Schema,
  String,
} from 'effect';
import { type Markdown, MarkdownParser } from 'effect/ui/html';

import { vocabularyOf, type WikiConfig } from './config.ts';
import { Frontmatter } from './frontmatter.ts';

/** The folder at the repo root that holds the pages. */
export const WIKI_DIR = 'wiki';

/** A problem `wiki check` reports: the file, its line when known, and why. */
export interface Problem {
  readonly file: string;
  readonly line: number | undefined;
  readonly message: string;
}

export interface Page {
  /** The page's file, relative to the wiki folder: `training/scaling.md`. */
  readonly path: string;
  /** Where the site serves it: `/training/scaling/`. */
  readonly address: string;
  /** Its first folder, which is its group in the navigation. */
  readonly group: Option.Option<string>;
  readonly frontmatter: Frontmatter;
  readonly source: string;
  readonly document: Markdown.Document;
}

/** A page's file relative to the repo root: `wiki/training/scaling.md`. */
export const fileOf = (page: Pick<Page, 'path'>) => `${WIKI_DIR}/${page.path}`;

const segmentsOf = (path: string) => String.split(path, '/');

/** `index.md` is `/`, `a/index.md` is `/a/`, and `a/b.md` is `/a/b/`. */
export const addressOf = (path: string) => {
  const segments = segmentsOf(String.replace(/\.md$/u, '')(path));

  const named =
    Array.last(segments).pipe(Option.getOrUndefined) === 'index'
      ? Array.dropRight(segments, 1)
      : segments;

  return Array.isReadonlyArrayNonEmpty(named)
    ? `/${Array.join(named, '/')}/`
    : '/';
};

export const groupOf = (path: string) => {
  const segments = segmentsOf(path);

  return segments.length > 1 ? Array.head(segments) : Option.none();
};

export const isHome = (page: Pick<Page, 'path'>) => page.path === 'index.md';

const isGroupIndex = (page: Pick<Page, 'path'>) =>
  segmentsOf(page.path).length === 2 && String.endsWith('/index.md')(page.path);

/**
 * Parses one page against the wiki's vocabulary and the host's. A page whose
 * frontmatter fails still yields a page, titled by its path, so the other
 * checks run over it.
 */
export const parsePage = (path: string, source: string, config: WikiConfig) => {
  const file = fileOf({ path });

  const parsed = MarkdownParser.parseMarkdownLenient(source, {
    ...vocabularyOf(config),
    frontmatter: Frontmatter,
  });

  const problems: Array<Problem> = Array.map(
    parsed.problems,
    ({ line, message }) => ({ file, line, message }),
  );

  const decoded = pipe(
    parsed.frontmatter,
    Option.flatMap((fields) =>
      Result.getSuccess(Schema.decodeUnknownResult(Frontmatter)(fields)),
    ),
  );

  const malformed = Array.some(parsed.problems, ({ message }) =>
    String.includes('frontmatter')(message),
  );

  if (Option.isNone(decoded) && !malformed) {
    problems.push({
      file,
      line: 1,
      message:
        'A page starts with frontmatter: a `---` block with `title` and `description`.',
    });
  }

  const page: Page = {
    path,
    address: addressOf(path),
    group: groupOf(path),
    frontmatter: Option.getOrElse(decoded, () => ({
      title: path,
      description: path,
    })),
    source,
    document: parsed.document,
  };

  return { page, problems };
};

const byOrder = Order.mapInput(
  Order.Number,
  (page: Page) => page.frontmatter.order ?? Number.POSITIVE_INFINITY,
);

const byTitle = Order.mapInput(
  Order.String,
  (page: Page) => page.frontmatter.title,
);

const indexFirst = Order.mapInput(
  Order.Boolean,
  (page: Page) => !isGroupIndex(page),
);

const pageOrder = Order.combineAll([indexFirst, byOrder, byTitle]);

/** One group of the navigation: top-level pages have no name. */
export interface NavGroup {
  readonly name: Option.Option<string>;
  readonly label: string;
  readonly pages: ReadonlyArray<Page>;
}

/** The label a page shows in the navigation. */
export const labelOf = (page: Page) =>
  page.frontmatter.label ?? page.frontmatter.title;

/**
 * The sidebar: top-level pages other than the home page first, then each
 * folder as a group. A group's `index.md` names it and leads it; groups and
 * pages go by `order`, then title.
 */
export const navigationOf = (pages: ReadonlyArray<Page>) => {
  const listed = Array.filter(pages, (page) => !isHome(page));

  const byGroup = Array.groupBy(listed, (page) =>
    Option.getOrElse(page.group, () => ''),
  );

  const topLevel: NavGroup = {
    name: Option.none(),
    label: '',
    pages: Array.sort(byGroup[''] ?? [], pageOrder),
  };

  const groups = Array.map(
    Array.filter(Record.toEntries(byGroup), ([name]) => name !== ''),
    ([name, members]): NavGroup & { readonly lead: Option.Option<Page> } => {
      const sorted = Array.sort(members, pageOrder);
      const lead = Array.findFirst(sorted, isGroupIndex);

      return {
        name: Option.some(name),
        label: Option.match(lead, { onNone: () => name, onSome: labelOf }),
        pages: sorted,
        lead,
      };
    },
  );

  const groupOrder = Order.combine(
    Order.mapInput(Order.Number, (group: (typeof groups)[number]) =>
      Option.match(group.lead, {
        onNone: () => Number.POSITIVE_INFINITY,
        onSome: (lead) => lead.frontmatter.order ?? Number.POSITIVE_INFINITY,
      }),
    ),
    Order.mapInput(
      Order.String,
      (group: (typeof groups)[number]) => group.label,
    ),
  );

  const named = Array.map(
    Array.sort(groups, groupOrder),
    ({ name, label, pages: members }): NavGroup => ({
      name,
      label,
      pages: members,
    }),
  );

  return topLevel.pages.length === 0 ? named : [topLevel, ...named];
};

/** Any node of a parsed page. */
export type Node = Markdown.Block | Markdown.Inline;

const childrenOf = (node: Node): ReadonlyArray<Node> =>
  Match.value(node).pipe(
    Match.tags({
      Heading: ({ content }) => content,
      Paragraph: ({ content }) => content,
      Emphasis: ({ content }) => content,
      Strong: ({ content }) => content,
      Strikethrough: ({ content }) => content,
      Link: ({ content }) => content,
      InlineIsland: ({ content }) => content,
      Island: ({ blocks }) => blocks,
      Blockquote: ({ blocks }) => blocks,
      List: ({ items }) => Array.flatMap(items, (item) => item.blocks),
      Table: ({ headerRow, bodyRows }) =>
        Array.flatMap([headerRow, ...bodyRows], (row) =>
          Array.flatMap(row.cells, (cell) => cell.content),
        ),
    }),
    Match.orElse((): ReadonlyArray<Node> => []),
  );

/** Every node of a document, each before what it holds, in source order. */
export const nodesOf = (document: Markdown.Document) => {
  const found: Array<Node> = [];

  const visit = (nodes: ReadonlyArray<Node>): void => {
    for (const node of nodes) {
      found.push(node);
      visit(childrenOf(node));
    }
  };

  visit(document.blocks);

  return found;
};

/** The plain text of inline content: what a heading's anchor is made from. */
export const plainText = (inlines: ReadonlyArray<Markdown.Inline>): string =>
  Array.join(
    Array.map(inlines, (inline) =>
      Match.valueTags(inline, {
        Text: ({ value }) => value,
        InlineCode: ({ value }) => value,
        HardBreak: () => ' ',
        Image: ({ alt }) => alt,
        Emphasis: ({ content }) => plainText(content),
        Strong: ({ content }) => plainText(content),
        Strikethrough: ({ content }) => plainText(content),
        Link: ({ content }) => plainText(content),
        InlineIsland: ({ content }) => plainText(content),
      }),
    ),
    '',
  );

/** GitHub's heading anchor: lower case, punctuation dropped, spaces as `-`. */
export const slugOf = (text: string) =>
  pipe(
    text,
    String.toLowerCase,
    String.trim,
    String.replaceAll(/[^\p{L}\p{N}\s_-]/gu, ''),
    String.replaceAll(/\s/gu, '-'),
  );

export interface Heading {
  readonly level: Markdown.HeadingLevel;
  readonly text: string;
  readonly slug: string;
}

/**
 * Every heading in document order, inside directives too, with its anchor.
 * A repeated anchor gets `-1`, `-2` and so on, as on GitHub.
 */
export const headingsOf = (document: Markdown.Document) => {
  const seen = new Map<string, number>();

  return Array.flatMap(nodesOf(document), (node): ReadonlyArray<Heading> => {
    if (!Predicate.isTagged(node, 'Heading')) return [];
    const text = plainText(node.content);
    const base = slugOf(text);
    const count = seen.get(base) ?? 0;

    seen.set(base, count + 1);

    return [
      {
        level: node.level,
        text,
        slug: count === 0 ? base : `${base}-${count}`,
      },
    ];
  });
};
