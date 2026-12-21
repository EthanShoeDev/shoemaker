import { Array, Match, Option, Predicate, Record, String } from 'effect';
import type { View } from 'effect/ui';
import { type Html, Markdown } from 'effect/ui/html';

import type { WikiConfig } from '../../src/config.ts';
import { Target, targetOf } from '../../src/links.ts';
import { plainText, slugOf } from '../../src/pages.ts';
import { codeKey, type Highlighted, sitePath } from './data.ts';

/** What rendering one page needs besides its document. */
export interface PageContext {
  readonly address: string;
  /** The page's file under `wiki/`, which relative links resolve against. */
  readonly path: string;
  readonly highlighted: Highlighted;
  readonly boardUrl: string | undefined;
  readonly config: WikiConfig;
}

const mapInlines = (
  inlines: ReadonlyArray<Markdown.Inline>,
): ReadonlyArray<Markdown.Inline> =>
  Array.map(inlines, (inline) =>
    Predicate.isTagged(inline, 'InlineIsland') && inline.name === 'Status'
      ? {
          ...inline,
          attributes: {
            ...inline.attributes,
            state: plainText(inline.content),
          },
        }
      : inline,
  );

const mapBlocks = (
  blocks: ReadonlyArray<Markdown.Block>,
): ReadonlyArray<Markdown.Block> =>
  Array.map(blocks, (block): Markdown.Block =>
    Match.value(block).pipe(
      Match.tags({
        Heading: (node) => ({ ...node, content: mapInlines(node.content) }),
        Paragraph: (node) => ({ ...node, content: mapInlines(node.content) }),
        Blockquote: (node) => ({ ...node, blocks: mapBlocks(node.blocks) }),
        List: (node) => ({
          ...node,
          items: Array.map(node.items, (item): Markdown.ListItem => ({
            ...item,
            blocks: mapBlocks(item.blocks),
          })),
        }),
        Island: (node) => ({
          ...node,
          blocks: mapBlocks(node.blocks),
          attributes:
            node.name === 'Tabs'
              ? {
                  ...node.attributes,
                  labels: Array.join(
                    Array.flatMap(node.blocks, (child) =>
                      Predicate.isTagged(child, 'Island') &&
                      child.name === 'Tab'
                        ? [child.attributes.label ?? '']
                        : [],
                    ),
                    '\n',
                  ),
                }
              : node.attributes,
        }),
      }),
      Match.orElse((node) => node),
    ),
  );

/**
 * The document with what the views need from a node's children put on the
 * node: a `Tabs` island's tab labels and a `Status` marker's state.
 */
export const prepare = (document: Markdown.Document): Markdown.Document => ({
  blocks: mapBlocks(document.blocks),
});

const ASIDE_TITLES: Readonly<Record<string, string>> = {
  note: 'Note',
  tip: 'Tip',
  caution: 'Caution',
  danger: 'Danger',
};

/** Where a link written on the page goes on the site. */
const hrefOf = (context: PageContext, url: string) => {
  const target = targetOf(context, url);

  if (target === undefined) return Option.none<string>();

  return Target.$match(target, {
    External: ({ url: external }) => Option.some(external),
    Page: ({ address, anchor }) =>
      Option.some(
        anchor.pipe(
          Option.match({
            onNone: () => sitePath(address),
            onSome: (id) => `${sitePath(address)}#${id}`,
          }),
        ),
      ),
    RepoFile: () => Option.none<string>(),
  });
};

/** The standard block directives' views. */
const blockViews = <Msg>(context: PageContext): Markdown.Islands<Msg> => ({
  Aside: (h, { type = 'note', title }, content) =>
    h.aside
      .class('aside', `aside-${type}`)
      .children(
        h.p.class('aside-title').children(title ?? ASIDE_TITLES[type] ?? type),
        ...content,
      ),
  Steps: (h, _attributes, content) => h.div.class('steps').children(content),
  Tabs: (h, { labels = '' }, content, occurrence) => {
    const group = `tabs-${occurrence}`;

    return h.div.class('tabs').children(
      ...Array.flatMap(String.split(labels, '\n'), (label, index) => [
        h.input
          .class('tab-radio')
          .attr('type', 'radio')
          .attr('name', group)
          .attr('id', `${group}-${index}`)
          .attr('checked', index === 0 ? '' : undefined),
        h.label
          .class('tab-label')
          .attr('for', `${group}-${index}`)
          .children(label),
      ]),
      h.div.class('tab-panels').children(content),
    );
  },
  Tab: (h, { label = '' }, content) =>
    h.section.class('tab').attr('aria-label', label).children(content),
  Details: (h, { summary = '' }, content) =>
    h.details.class('details').children(h.summary(summary), ...content),
  Cards: (h, _attributes, content) => h.div.class('cards').children(content),
  Card: (h, { title = '' }, content) =>
    h.article
      .class('card')
      .children(h.p.class('card-title').children(title), ...content),
  LinkCard: (h, { title = '', href = '', description }) =>
    h.a
      .class('card', 'link-card')
      .attr(
        'href',
        Option.getOrElse(hrefOf(context, href), () => href),
      )
      .children(
        h.span.class('card-title').children(title),
        description === undefined ? null : h.span.children(description),
      ),
  FileTree: (h, _attributes, content) =>
    h.div.class('file-tree').children(content),
});

/** The standard inline directives' views. */
const inlineViews = <Msg>(context: PageContext): Markdown.Islands<Msg> => ({
  Status: (h, { state = '', date = '' }) =>
    h.span
      .class('status', `status-${state}`)
      .children(h.strong(state), ` ${date}`),
  Thread: (h, { id = '' }, content) =>
    context.boardUrl === undefined
      ? h.span
          .class('thread')
          .children(...content, ' (', h.code.children(id), ')')
      : h.a
          .class('thread')
          .attr('href', `${context.boardUrl}/?thread=${encodeURIComponent(id)}`)
          .children(content),
});

const hostViews = <Msg>(
  directives: WikiConfig['directives'],
): Markdown.Islands<Msg> =>
  Record.map(
    directives ?? {},
    (directive): Markdown.IslandView<Msg> =>
      (h, attributes, content, occurrence) =>
        directive.view(h, attributes, content, occurrence),
  );

/**
 * A page's blocks: headings carry their anchors, links go to addresses,
 * code is highlighted, and every directive renders, the host's included.
 */
export const pageBlocks = <Msg>(
  h: Html.H<Msg>,
  document: Markdown.Document,
  context: PageContext,
): Array<View.Content<Msg>> => {
  const seen = new Map<string, number>();

  return Markdown.viewBlocks(h, prepare(document), {
    views: {
      Heading: (h, heading, content) => {
        const base = slugOf(plainText(heading.content));
        const count = seen.get(base) ?? 0;
        const slug = count === 0 ? base : `${base}-${count}`;

        seen.set(base, count + 1);

        return h
          .el(`h${heading.level}`)
          .attr('id', slug)
          .children(
            ...content,
            h.a
              .class('anchor')
              .attr('href', `#${slug}`)
              .attr('aria-hidden', 'true')
              .children('#'),
          );
      },
      Link: (h, link, content) =>
        Option.match(hrefOf(context, link.url), {
          onNone: () =>
            h.span.class('repo-file').attr('title', link.url).children(content),
          onSome: (href) =>
            Markdown.defaultViews.Link(h, { ...link, url: href }, content),
        }),
      CodeBlock: (h, block) => {
        const language = Option.getOrElse(block.language, () => 'text');

        const lines = Option.match(
          Record.get(context.highlighted, codeKey(language, block.value)),
          {
            onNone: () => [block.value],
            onSome: (tokens) =>
              Array.flatMap(tokens, (line, index) => [
                ...(index === 0 ? [] : ['\n']),
                h.span
                  .class('line')
                  .children(
                    Array.map(line, (token) =>
                      h.span.style(token.style).children(token.content),
                    ),
                  ),
              ]),
          },
        );

        return h.pre
          .class('code')
          .attr('data-language', language)
          .children(h.code.children(lines));
      },
      Table: (h, table, headerRow, bodyRows) =>
        h.div
          .class('table')
          .children(Markdown.defaultViews.Table(h, table, headerRow, bodyRows)),
    },
    islands: {
      ...blockViews(context),
      ...hostViews(context.config.directives),
    },
    inlineIslands: {
      ...inlineViews(context),
      ...hostViews(context.config.inlineDirectives),
    },
  });
};
