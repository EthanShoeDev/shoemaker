import {
  Array,
  Match,
  Option,
  Predicate,
  Record,
  RegExp,
  Result,
  String,
} from 'effect';
import { Mount, type View } from 'effect/ui';
import { type Html, HtmlMount, Markdown } from 'effect/ui/html';
import { Tabs } from 'effect/ui/kit';

import { DIAGRAM_LANGUAGE, fenceOf, type LineMark } from '../../src/code.ts';
import type { WikiConfig } from '../../src/config.ts';
import type { SvgNode } from '../../src/diagrams.ts';
import {
  ENTRY_ISLAND,
  fileIconOf,
  treeIslands,
  treeOf,
} from '../../src/filetree.ts';
import {
  FILE_ICONS,
  ICON_NAMES,
  type IconName,
  ICONS,
  type IconPart,
} from '../../src/icons.ts';
import { Target, targetOf } from '../../src/links.ts';
import { plainText, slugOf } from '../../src/pages.ts';
import { codeKey, type Diagrams, type Highlighted, sitePath } from './data.ts';
import { syncedGroup, type TabChoices } from './messages.ts';

/** What rendering one page needs besides its document. */
export interface PageContext<Msg> {
  readonly address: string;
  /** The page's file under `wiki/`, which relative links resolve against. */
  readonly path: string;
  readonly highlighted: Highlighted;
  readonly diagrams: Diagrams;
  readonly boardUrl: string | undefined;
  readonly config: WikiConfig;
  /** Each tab group's chosen label. */
  readonly tabs: TabChoices;
  /** The code blocks just copied, by key. */
  readonly copied: ReadonlyArray<string>;
  /** A heading entered or left the band where it counts as being read. */
  readonly onHeading: (slug: string, onScreen: boolean) => Msg;
  readonly onTab: (group: string, label: string) => Msg;
  readonly onCopy: (key: string, code: string) => Msg;
}

const isIconName = (name: string | undefined): name is IconName =>
  Array.some(ICON_NAMES, (known) => known === name);

const ICON_ATTRIBUTES: Readonly<Record<string, string>> = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '2',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'aria-hidden': 'true',
};

const partView = <Msg>(h: Html.H<Msg>, part: IconPart) => {
  switch (part.tag) {
    case 'path': {
      return h.path.attr('d', part.d);
    }

    case 'circle': {
      return h.circle.attrs({
        cx: `${part.cx}`,
        cy: `${part.cy}`,
        r: `${part.r}`,
      });
    }

    case 'ellipse': {
      return h.ellipse.attrs({
        cx: `${part.cx}`,
        cy: `${part.cy}`,
        rx: `${part.rx}`,
        ry: `${part.ry}`,
      });
    }

    case 'rect': {
      return h.rect.attrs({
        x: `${part.x}`,
        y: `${part.y}`,
        width: `${part.width}`,
        height: `${part.height}`,
        rx: `${part.rx}`,
      });
    }

    case 'polyline': {
      return h.polyline.attr('points', part.points);
    }

    case 'polygon': {
      return h.polygon.attr('points', part.points);
    }
  }
};

/** An icon's SVG, sized and colored by `classes`. */
export const iconView = <Msg>(
  h: Html.H<Msg>,
  parts: ReadonlyArray<IconPart>,
  classes: string,
) =>
  h.svg
    .attrs(ICON_ATTRIBUTES)
    .class('shrink-0', classes)
    .children(Array.map(parts, (part) => partView(h, part)));

/** A named icon from the built-in set. */
export const icon = <Msg>(h: Html.H<Msg>, name: IconName, classes: string) =>
  iconView(h, ICONS[name], classes);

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

const isTab = (block: Markdown.Block): block is Markdown.Island =>
  Predicate.isTagged(block, 'Island') && block.name === 'Tab';

/**
 * The document with what the views need from a node's children put on the
 * node: a `Tabs` group's key, labels and icons, a `FileTree`'s
 * entries as islands, and a `Status` marker's state.
 */
export const prepare = (
  document: Markdown.Document,
  address: string,
): Markdown.Document => {
  let tabGroups = 0;

  const tabsOf = (
    node: Markdown.Island,
    blocks: ReadonlyArray<Markdown.Block>,
  ) => {
    tabGroups += 1;

    const group = Option.match(Option.fromNullishOr(node.attributes.syncKey), {
      onNone: () => `${address}#tabs-${tabGroups}`,
      onSome: syncedGroup,
    });

    // The tabs come first, so a tab and its panel share an index.
    const tabs = Array.filter(blocks, isTab);
    const others = Array.filter(blocks, (block) => !isTab(block));

    const joined = (name: string) =>
      Array.join(
        Array.map(tabs, (tab) => tab.attributes[name] ?? ''),
        '\n',
      );

    return {
      ...node,
      attributes: {
        ...node.attributes,
        group,
        labels: joined('label'),
        icons: joined('icon'),
      },
      blocks: [...tabs, ...others],
    };
  };

  const mapBlocks = (
    blocks: ReadonlyArray<Markdown.Block>,
  ): ReadonlyArray<Markdown.Block> =>
    Array.map(blocks, (block): Markdown.Block =>
      Match.value(block).pipe(
        Match.tags({
          Heading: (node) => ({ ...node, content: mapInlines(node.content) }),
          Paragraph: (node) => ({
            ...node,
            content: mapInlines(node.content),
          }),
          Blockquote: (node) => ({ ...node, blocks: mapBlocks(node.blocks) }),
          List: (node) => ({
            ...node,
            items: Array.map(node.items, (item): Markdown.ListItem => ({
              ...item,
              blocks: mapBlocks(item.blocks),
            })),
          }),
          Island: (node): Markdown.Block => {
            if (node.name === 'FileTree')
              return Result.match(treeOf(node.blocks), {
                onFailure: () => node,
                onSuccess: (entries) => ({
                  ...node,
                  blocks: treeIslands(entries),
                }),
              });

            return node.name === 'Tabs'
              ? tabsOf(node, mapBlocks(node.blocks))
              : { ...node, blocks: mapBlocks(node.blocks) };
          },
        }),
        Match.orElse((node) => node),
      ),
    );

  return { blocks: mapBlocks(document.blocks) };
};

/** Where a link written on the page goes on the site. */
const hrefOf = <Msg>(context: PageContext<Msg>, url: string) => {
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

// No margin above a directive's first block or below its last.
const FLUSH = '[&>:first-child]:mt-0 [&>:last-child]:mb-0';

/** A page's prose: Markdown's elements, styled by the typography plugin. */
export const PROSE =
  'prose prose-gray dark:prose-invert max-w-none prose-headings:scroll-mt-20 prose-a:text-accent-low dark:prose-a:text-accent-high prose-code:before:content-none prose-code:after:content-none prose-code:rounded prose-code:bg-gray-100 prose-code:px-1.5 prose-code:py-0.5 prose-code:font-medium dark:prose-code:bg-gray-800';

const ASIDES = {
  note: {
    title: 'Note',
    icon: 'information',
    classes:
      'border-blue-500 bg-blue-50 dark:bg-blue-950/40 [--aside:var(--color-blue-700)] dark:[--aside:var(--color-blue-300)]',
  },
  tip: {
    title: 'Tip',
    icon: 'rocket',
    classes:
      'border-violet-500 bg-violet-50 dark:bg-violet-950/40 [--aside:var(--color-violet-700)] dark:[--aside:var(--color-violet-300)]',
  },
  caution: {
    title: 'Caution',
    icon: 'warning',
    classes:
      'border-amber-500 bg-amber-50 dark:bg-amber-950/40 [--aside:var(--color-amber-700)] dark:[--aside:var(--color-amber-300)]',
  },
  danger: {
    title: 'Danger',
    icon: 'danger',
    classes:
      'border-red-500 bg-red-50 dark:bg-red-950/40 [--aside:var(--color-red-700)] dark:[--aside:var(--color-red-300)]',
  },
} as const satisfies Record<
  string,
  { readonly title: string; readonly icon: IconName; readonly classes: string }
>;

const BADGES: Readonly<Record<string, string>> = {
  default: 'bg-accent/15 text-accent-low ring-accent/30 dark:text-accent-high',
  note: 'bg-blue-500/15 text-blue-700 ring-blue-500/30 dark:text-blue-300',
  tip: 'bg-violet-500/15 text-violet-700 ring-violet-500/30 dark:text-violet-300',
  success:
    'bg-emerald-500/15 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300',
  caution:
    'bg-amber-500/15 text-amber-800 ring-amber-500/30 dark:text-amber-300',
  danger: 'bg-red-500/15 text-red-700 ring-red-500/30 dark:text-red-300',
};

const BADGE_SIZES: Readonly<Record<string, string>> = {
  small: 'px-1.5 py-px text-[0.7rem]',
  medium: 'px-2 py-0.5 text-xs',
  large: 'px-2.5 py-0.5 text-sm',
};

const STATUSES: Readonly<Record<string, string>> = {
  idea: 'bg-gray-500/10 text-gray-700 ring-gray-500/25 dark:text-gray-300 [--dot:var(--color-gray-400)]',
  proposed:
    'bg-amber-500/10 text-amber-800 ring-amber-500/30 dark:text-amber-300 [--dot:var(--color-amber-500)]',
  approved:
    'bg-sky-500/10 text-sky-800 ring-sky-500/30 dark:text-sky-300 [--dot:var(--color-sky-500)]',
  building:
    'bg-accent/10 text-accent-low ring-accent/30 dark:text-accent-high [--dot:var(--color-accent)]',
  done: 'bg-emerald-500/10 text-emerald-800 ring-emerald-500/30 dark:text-emerald-300 [--dot:var(--color-emerald-500)]',
  partial:
    'bg-orange-500/10 text-orange-800 ring-orange-500/30 dark:text-orange-300 [--dot:var(--color-orange-500)]',
  blocked:
    'bg-red-500/10 text-red-800 ring-red-500/30 dark:text-red-300 [--dot:var(--color-red-500)]',
  dropped:
    'bg-gray-500/10 text-gray-500 ring-gray-500/25 line-through [--dot:var(--color-gray-400)]',
};

const BUTTONS: Readonly<Record<string, string>> = {
  primary:
    'bg-accent text-white shadow-sm hover:bg-accent-low dark:hover:bg-accent-high dark:hover:text-gray-950',
  secondary:
    'border border-gray-300 text-gray-900 hover:border-gray-500 dark:border-gray-700 dark:text-gray-100 dark:hover:border-gray-500',
  minimal: 'text-accent-low hover:underline dark:text-accent-high',
};

const FILE_TONES: Readonly<Record<string, string>> = {
  ts: 'text-blue-500',
  js: 'text-yellow-500',
  data: 'text-orange-500',
  text: 'text-gray-400',
  css: 'text-violet-500',
  html: 'text-orange-600',
  image: 'text-emerald-500',
  code: 'text-teal-500',
  lock: 'text-gray-400',
  plain: 'text-gray-400',
};

const LINE_MARKS: Readonly<Record<LineMark, string>> = {
  mark: 'border-accent bg-accent/10',
  ins: 'border-emerald-500 bg-emerald-500/10',
  del: 'border-red-500 bg-red-500/10',
};

interface Token {
  readonly content: string;
  readonly style: Readonly<Record<string, string>>;
}

/** One run of a code line: its text, its style and whether it is marked. */
interface Run extends Token {
  readonly marked: boolean;
}

/** The runs of a line, split where marked text starts and ends. */
const runsOf = (
  tokens: ReadonlyArray<Token>,
  texts: ReadonlyArray<string>,
): ReadonlyArray<Run> => {
  const line = Array.join(
    Array.map(tokens, (token) => token.content),
    '',
  );

  const wanted = Array.filter(texts, String.isNonEmpty);
  const marked = new Set<number>();

  if (Array.isReadonlyArrayNonEmpty(wanted)) {
    const pattern = new globalThis.RegExp(
      Array.join(Array.map(wanted, RegExp.escape), '|'),
      'gu',
    );

    for (const match of String.matchAll(pattern)(line)) {
      const start = match.index ?? 0;

      for (let at = start; at < start + match[0].length; at += 1)
        marked.add(at);
    }
  }

  const runs: Array<Run> = [];
  let offset = 0;

  for (const token of tokens) {
    let start = 0;

    for (let at = 1; at <= token.content.length; at += 1) {
      if (
        at === token.content.length ||
        marked.has(offset + at) !== marked.has(offset + at - 1)
      ) {
        runs.push({
          content: String.slice(start, at)(token.content),
          style: token.style,
          marked: marked.has(offset + start),
        });

        start = at;
      }
    }

    offset += token.content.length;
  }

  return runs;
};

const svgView = <Msg>(h: Html.H<Msg>, node: SvgNode): View.Content<Msg> =>
  Array.reduce(
    Record.toEntries(node.attributes),
    h.el(node.tag),
    (element, [name, value]) => element.attr(name, value),
  ).children(
    Array.map(node.children, (child) =>
      Predicate.isString(child) ? child : svgView(h, child),
    ),
  );

/** A diagram's colors per theme, as the SVG's variables read them. */
const DIAGRAM_COLORS =
  '[--diagram-bg:var(--color-white)] [--diagram-fg:var(--color-gray-800)] [--diagram-line:var(--color-gray-400)] [--diagram-accent:var(--color-accent)] [--diagram-muted:var(--color-gray-500)] [--diagram-surface:var(--color-gray-50)] [--diagram-border:var(--color-gray-300)] dark:[--diagram-bg:var(--color-gray-950)] dark:[--diagram-fg:var(--color-gray-100)] dark:[--diagram-line:var(--color-gray-500)] dark:[--diagram-muted:var(--color-gray-400)] dark:[--diagram-surface:var(--color-gray-900)] dark:[--diagram-border:var(--color-gray-700)]';

const DOT = 'size-2.5 rounded-full bg-gray-300 dark:bg-gray-700';

const codeView = <Msg>(
  h: Html.H<Msg>,
  block: Markdown.CodeBlock,
  occurrence: number,
  context: PageContext<Msg>,
) => {
  const language = Option.getOrElse(block.language, () => 'text');

  const diagram =
    language === DIAGRAM_LANGUAGE
      ? Record.get(context.diagrams, codeKey(DIAGRAM_LANGUAGE, block.value))
      : Option.none();

  if (Option.isSome(diagram))
    return h.figure
      .class(
        'not-prose my-8 flex justify-center overflow-x-auto rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-950 [&_svg]:h-auto [&_svg]:max-w-full [&_text]:font-sans',
        DIAGRAM_COLORS,
      )
      .attr('data-diagram', '')
      .children(svgView(h, diagram.value));

  const fence = Result.getOrElse(
    fenceOf(
      language,
      Option.getOrElse(block.meta, () => ''),
      block.value,
    ),
    () => ({
      language,
      code: block.value,
      title: Option.none<string>(),
      frame: 'plain' as const,
      marks: [],
      texts: [],
    }),
  );

  const lines = Option.getOrElse(
    Record.get(context.highlighted, codeKey(fence.language, fence.code)),
    () =>
      Array.map(String.split(fence.code, '\n'), (line) => [
        { content: line, style: {} },
      ]),
  );

  const key = `code-${occurrence}`;
  const copied = Array.contains(context.copied, key);
  const title = Option.getOrElse(fence.title, () => '');

  const header = Match.value(fence.frame).pipe(
    Match.when('plain', () => null),
    Match.when('terminal', () =>
      h.div
        .class(
          'flex items-center gap-3 border-b border-gray-200 bg-gray-100 px-4 py-2 dark:border-gray-800 dark:bg-gray-900',
        )
        .children(
          h.span
            .class('flex gap-1.5')
            .attr('aria-hidden', 'true')
            .children(h.span.class(DOT), h.span.class(DOT), h.span.class(DOT)),
          h.span
            .class('text-xs font-medium text-gray-500 dark:text-gray-400')
            .children(title === '' ? 'Terminal' : title),
        ),
    ),
    Match.when('editor', () =>
      h.div
        .class(
          'flex border-b border-gray-200 bg-gray-100 dark:border-gray-800 dark:bg-gray-900',
        )
        .children(
          h.span
            .class(
              '-mb-px border-b-2 border-accent bg-gray-50 px-4 py-2 font-mono text-xs text-gray-700 dark:bg-gray-950 dark:text-gray-300',
            )
            .children(title),
        ),
    ),
    Match.exhaustive,
  );

  return h.figure
    .class(
      'not-prose group relative my-6 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-950',
    )
    .attr('data-frame', fence.frame)
    .children(
      header,
      h.pre
        .class('overflow-x-auto py-3 font-mono text-[0.85rem] leading-6')
        .attr('data-language', language)
        .children(
          h.code.children(
            Array.flatMap(lines, (line, index) => {
              const mark = fence.marks[index];

              return [
                ...(index === 0 ? [] : ['\n']),
                h.span
                  .class(
                    'line inline-block min-w-full border-l-2 px-4',
                    mark === undefined
                      ? 'border-transparent'
                      : LINE_MARKS[mark],
                  )
                  .attr('data-mark', mark)
                  .children(
                    Array.map(runsOf(line, fence.texts), (run) => {
                      const span = h.span
                        .class('text-(--shiki-light) dark:text-(--shiki-dark)')
                        .style(run.style)
                        .children(run.content);

                      return run.marked
                        ? h.mark
                            .class(
                              'rounded bg-accent/20 px-0.5 text-inherit dark:bg-accent/30',
                            )
                            .children(span)
                        : span;
                    }),
                  ),
              ];
            }),
          ),
        ),
      h.button
        .class(
          'absolute right-2 flex items-center gap-1 rounded-md border border-gray-200 bg-white/90 px-2 py-1 text-xs text-gray-600 opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 dark:border-gray-700 dark:bg-gray-900/90 dark:text-gray-300',
          fence.frame === 'plain' ? 'top-2' : 'top-11',
          copied && 'opacity-100',
        )
        .attr('type', 'button')
        .attr('aria-label', copied ? 'Copied' : 'Copy code')
        .on('click', context.onCopy(key, fence.code))
        .children(
          icon(h, copied ? 'check' : 'copy', 'size-3.5'),
          copied ? 'Copied' : 'Copy',
        ),
    );
};

/** The tab a group shows: the reader's choice, or its first. */
const chosenTab = (
  tabs: TabChoices,
  group: string,
  labels: ReadonlyArray<string>,
) =>
  Array.findFirstIndex(labels, (label) => label === tabs[group]).pipe(
    Option.getOrElse(() => 0),
  );

// A comment renders as a paragraph beside its entry's name.
const ENTRY_ROW =
  'flex items-center gap-2 rounded px-1.5 py-0.5 [&>p]:m-0 [&>p]:font-sans [&>p]:text-[0.85em] [&>p]:text-gray-500 dark:[&>p]:text-gray-400';

const STEPS =
  'steps my-6 [&>ol]:list-none [&>ol]:ps-0 [&>ol]:[counter-reset:step] [&>ol>li]:relative [&>ol>li]:ps-12 [&>ol>li]:pb-2 [&>ol>li]:[counter-increment:step] [&>ol>li]:marker:content-none [&>ol>li]:before:absolute [&>ol>li]:before:start-0 [&>ol>li]:before:top-0 [&>ol>li]:before:flex [&>ol>li]:before:size-8 [&>ol>li]:before:items-center [&>ol>li]:before:justify-center [&>ol>li]:before:rounded-full [&>ol>li]:before:border [&>ol>li]:before:border-gray-300 [&>ol>li]:before:bg-white [&>ol>li]:before:text-sm [&>ol>li]:before:font-semibold [&>ol>li]:before:text-gray-900 [&>ol>li]:before:content-[counter(step)] dark:[&>ol>li]:before:border-gray-700 dark:[&>ol>li]:before:bg-gray-900 dark:[&>ol>li]:before:text-white [&>ol>li]:after:absolute [&>ol>li]:after:start-4 [&>ol>li]:after:top-10 [&>ol>li]:after:bottom-0 [&>ol>li]:after:w-px [&>ol>li]:after:bg-gray-200 dark:[&>ol>li]:after:bg-gray-800 [&>ol>li:last-child]:after:hidden';

/** The standard block directives' views. */
const blockViews = <Msg>(context: PageContext<Msg>): Markdown.Islands<Msg> => ({
  Aside: (h, { type = 'note', title, icon: iconName }, content) => {
    const aside =
      type === 'tip' || type === 'caution' || type === 'danger'
        ? ASIDES[type]
        : ASIDES.note;

    return h.aside
      .class(
        'not-prose my-6 rounded-r-lg border-l-4 px-4 py-3',
        aside.classes,
        `aside-${type}`,
      )
      .children(
        h.p
          .class('mb-1 flex items-center gap-2 font-semibold text-(--aside)')
          .children(
            icon(h, isIconName(iconName) ? iconName : aside.icon, 'size-4.5'),
            title ?? aside.title,
          ),
        h.div.class(PROSE, 'prose-sm', FLUSH).children(content),
      );
  },
  Steps: (h, _attributes, content) => h.div.class(STEPS).children(content),
  Tabs: (h, { group = '', labels = '', icons = '' }, content, occurrence) => {
    const names = String.split(labels, '\n');
    const iconNames = String.split(icons, '\n');

    return Tabs(h, {
      key: `tabs-${occurrence}`,
      props: {
        value: `${chosenTab(context.tabs, group, names)}`,
        tabs: Array.map(names, (_label, index) => ({ value: `${index}` })),
        // Prerendered pages hold every panel.
        keepMounted: true,
      },
      onEmit: {
        Selected: ({ value }) =>
          context.onTab(group, names[Number(value)] ?? ''),
      },
      view: (tabs) =>
        tabs.root(h.div.class('tabs my-6')).children(
          tabs
            .list(
              h.div.class(
                'not-prose flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-gray-800',
              ),
            )
            .children(
              Array.map(names, (label, index) => {
                const iconName = iconNames[index];

                return tabs
                  .tab({
                    element: h.button.class(
                      '-mb-px flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm font-medium whitespace-nowrap text-gray-500 transition hover:text-gray-900 data-active:border-accent data-active:text-accent-low dark:text-gray-400 dark:hover:text-gray-100 dark:data-active:text-accent-high',
                    ),
                    value: `${index}`,
                  })
                  .children(
                    isIconName(iconName) ? icon(h, iconName, 'size-4') : null,
                    label,
                  );
              }),
            ),
          h.div.class('pt-3').children(
            Array.map(names, (_label, index) =>
              tabs
                .panel({
                  element: h.section.class('tab', FLUSH),
                  value: `${index}`,
                })
                ?.children(content[index]),
            ),
            Array.drop(content, names.length),
          ),
        ),
    });
  },
  Tab: (h, _attributes, content) => h.div.class(FLUSH).children(content),
  Details: (h, { summary = '' }, content) =>
    h.details
      .class(
        'group my-6 rounded-xl border border-gray-200 dark:border-gray-800',
      )
      .children(
        h.summary
          .class(
            'not-prose flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold text-gray-900 marker:content-none dark:text-gray-100 [&::-webkit-details-marker]:hidden',
          )
          .children(
            icon(
              h,
              'chevron-right',
              'size-4 text-gray-400 transition group-open:rotate-90',
            ),
            summary,
          ),
        h.div.class('px-4 pb-1', FLUSH).children(content),
      ),
  Cards: (h, { stagger }, content) =>
    h.div
      .class(
        'cards not-prose my-6 grid gap-4 sm:grid-cols-2',
        stagger === 'true' && 'sm:pb-12 sm:[&>:nth-child(2n)]:translate-y-12',
      )
      .children(content),
  Card: (h, { title = '', icon: iconName }, content) =>
    h.article
      .class(
        'card rounded-xl border border-gray-200 bg-gray-50/70 p-5 dark:border-gray-800 dark:bg-gray-900/60',
      )
      .children(
        h.p
          .class(
            'flex items-center gap-3 text-lg font-semibold text-gray-900 dark:text-white',
          )
          .children(
            isIconName(iconName)
              ? h.span
                  .class(
                    'flex size-9 items-center justify-center rounded-lg bg-accent/15 text-accent-low dark:text-accent-high',
                  )
                  .children(icon(h, iconName, 'size-5'))
              : null,
            title,
          ),
        h.div.class(PROSE, 'prose-sm mt-3', FLUSH).children(content),
      ),
  LinkCard: (h, { title = '', href = '', description }) =>
    h.a
      .class(
        'card group flex items-center justify-between gap-4 rounded-xl border border-gray-200 p-5 transition hover:border-accent hover:shadow-sm dark:border-gray-800 dark:hover:border-accent',
      )
      .attr(
        'href',
        Option.getOrElse(hrefOf(context, href), () => href),
      )
      .children(
        h.span
          .class('flex flex-col gap-1')
          .children(
            h.span
              .class('text-lg font-semibold text-gray-900 dark:text-white')
              .children(title),
            description === undefined
              ? null
              : h.span
                  .class('text-sm text-gray-600 dark:text-gray-400')
                  .children(description),
          ),
        icon(
          h,
          'right-arrow',
          'size-5 text-gray-400 transition group-hover:translate-x-1 group-hover:text-accent',
        ),
      ),
  FileTree: (h, _attributes, content) =>
    h.div
      .class(
        'not-prose my-6 overflow-x-auto rounded-xl border border-gray-200 bg-gray-50 p-3 font-mono text-sm text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200',
      )
      .attr('data-file-tree', '')
      .children(h.ul.children(content)),
  [ENTRY_ISLAND]: (h, { kind, name = '', highlighted, comment }, content) => {
    const hasComment = comment === 'true';
    const note = hasComment ? Array.take(content, 1) : [];
    const children = hasComment ? Array.drop(content, 1) : content;

    const label = h.span
      .class(
        'rounded px-1',
        highlighted === 'true' &&
          'bg-accent/15 font-semibold text-accent-low dark:text-accent-high',
      )
      .children(name);

    if (kind === 'placeholder')
      return h.li
        .class('px-1.5 py-0.5 text-gray-400')
        .attr('data-entry', 'placeholder')
        .children(name);

    if (kind === 'folder')
      return h.li.attr('data-entry', 'folder').children(
        h.details
          .class('group/folder')
          .attr('open', '')
          .children(
            h.summary
              .class(
                ENTRY_ROW,
                'cursor-pointer list-none marker:content-none hover:bg-gray-200/60 dark:hover:bg-gray-800 [&::-webkit-details-marker]:hidden',
              )
              .children(
                iconView(
                  h,
                  FILE_ICONS.folder,
                  'size-4 text-accent group-open/folder:hidden',
                ),
                iconView(
                  h,
                  FILE_ICONS['folder-open'],
                  'hidden size-4 text-accent group-open/folder:block',
                ),
                label,
                ...note,
              ),
            h.ul
              .class(
                'ms-3.5 border-s border-gray-200 ps-2 dark:border-gray-700',
              )
              .children(children),
          ),
      );

    const file = fileIconOf(name);

    return h.li
      .attr('data-entry', 'file')
      .children(
        h.div
          .class(ENTRY_ROW)
          .children(
            iconView(
              h,
              FILE_ICONS[file.icon],
              `size-4 ${FILE_TONES[file.tone] ?? ''}`,
            ),
            label,
            ...note,
          ),
      );
  },
});

/** The standard inline directives' views. */
const inlineViews = <Msg>(
  context: PageContext<Msg>,
): Markdown.Islands<Msg> => ({
  Status: (h, { state = '', date = '' }) =>
    h.span
      .class(
        'not-prose inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 align-middle text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
        STATUSES[state] ?? STATUSES.idea,
        `status-${state}`,
      )
      .children(
        h.span
          .class('size-1.5 rounded-full bg-(--dot)')
          .attr('aria-hidden', 'true'),
        state,
        h.span.class('font-normal opacity-75').children(` ${date}`),
      ),
  Thread: (h, { id = '' }, content) =>
    context.boardUrl === undefined
      ? h.span
          .class('thread')
          .children(...content, ' (', h.code.children(id), ')')
      : h.a
          .class('thread inline-flex items-center gap-1')
          .attr('href', `${context.boardUrl}/?thread=${encodeURIComponent(id)}`)
          .children(icon(h, 'comment', 'size-3.5'), ...content),
  Badge: (h, { variant = 'default', size = 'medium' }, content) =>
    h.span
      .class(
        'not-prose inline-flex items-center rounded-full align-middle font-medium ring-1 ring-inset',
        BADGES[variant] ?? BADGES.default,
        BADGE_SIZES[size] ?? BADGE_SIZES.medium,
      )
      .attr('data-badge', variant)
      .children(content),
  Icon: (h, { name, label }) =>
    isIconName(name)
      ? h.span
          .class('inline-flex align-[-0.2em]')
          .attr('role', label === undefined ? undefined : 'img')
          .attr('aria-label', label)
          .children(icon(h, name, 'size-[1.15em]'))
      : undefined,
  LinkButton: (
    h,
    { href = '', variant = 'primary', icon: iconName },
    content,
  ) =>
    h.a
      .class(
        'not-prose my-1 me-2 inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold no-underline transition',
        BUTTONS[variant] ?? BUTTONS.primary,
      )
      .attr(
        'href',
        Option.getOrElse(hrefOf(context, href), () => href),
      )
      .children(
        ...content,
        isIconName(iconName) ? icon(h, iconName, 'size-4') : null,
      ),
});

/** Whether the page's contents list a heading. */
export const isInContents = ({ level }: { readonly level: number }) =>
  level === 2 || level === 3;

/** The band under the header where a heading counts as being read. */
const READING_BAND = HtmlMount.OnScreen({ rootMargin: '-64px 0px -66% 0px' });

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
 * code is framed and highlighted, diagrams are drawn, and every directive
 * renders, the host's included.
 */
export const pageBlocks = <Msg>(
  h: Html.H<Msg>,
  document: Markdown.Document,
  context: PageContext<Msg>,
): Array<View.Content<Msg>> => {
  const seen = new Map<string, number>();

  return Markdown.viewBlocks(h, prepare(document, context.address), {
    views: {
      Heading: (h, heading, content) => {
        const base = slugOf(plainText(heading.content));
        const count = seen.get(base) ?? 0;
        const slug = count === 0 ? base : `${base}-${count}`;

        seen.set(base, count + 1);

        const element = h[`h${heading.level}`].attr('id', slug).class('group');

        return (
          isInContents(heading)
            ? element.onMount(
                READING_BAND.pipe(
                  Mount.map((onScreen) => context.onHeading(slug, onScreen)),
                ),
              )
            : element
        ).children(
          ...content,
          h.a
            .class(
              'anchor ms-2 font-normal text-gray-400 no-underline opacity-0 transition group-hover:opacity-100',
            )
            .attr('href', `#${slug}`)
            .attr('aria-hidden', 'true')
            .children('#'),
        );
      },
      Link: (h, link, content) =>
        Option.match(hrefOf(context, link.url), {
          onNone: () =>
            h.span
              .class('repo-file border-b border-dotted border-gray-400')
              .attr('title', link.url)
              .children(content),
          onSome: (href) =>
            Markdown.defaultViews.Link(h, { ...link, url: href }, content),
        }),
      CodeBlock: (h, block, occurrence) =>
        codeView(h, block, occurrence, context),
      Table: (h, table, headerRow, bodyRows) =>
        h.div
          .class('my-6 overflow-x-auto [&>table]:my-0')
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
