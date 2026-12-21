import { Array, Match, Option, Predicate, Result, String } from 'effect';
import type { Markdown } from 'effect/ui/html';

import type { FileIconName } from './icons.ts';
import { plainText } from './pages.ts';

/** One entry of a file tree. */
export interface TreeEntry {
  readonly kind: 'folder' | 'file' | 'placeholder';
  readonly name: string;
  readonly highlighted: boolean;
  /** The text after its name. */
  readonly comment: ReadonlyArray<Markdown.Inline>;
  readonly children: ReadonlyArray<TreeEntry>;
}

const NOT_A_LIST =
  'A `FileTree` holds one bulleted list: a nested list is a folder’s contents.';

interface Named {
  readonly name: string;
  readonly highlighted: boolean;
  readonly rest: ReadonlyArray<Markdown.Inline>;
}

/** The name an item opens with, and the inlines after it. */
const nameOf = (
  inlines: ReadonlyArray<Markdown.Inline>,
): Option.Option<Named> =>
  Option.flatMap(Array.head(inlines), (first) => {
    const rest = Array.drop(inlines, 1);

    return Match.value(first).pipe(
      Match.tags({
        Strong: ({ content }) =>
          Option.some<Named>({
            name: plainText(content),
            highlighted: true,
            rest,
          }),
        InlineCode: ({ value }) =>
          Option.some<Named>({ name: value, highlighted: false, rest }),
        Text: (text) => {
          const trimmed = String.trimStart(text.value);

          return Option.some<Named>(
            String.search(/\s/u)(trimmed).pipe(
              Option.match({
                onNone: () => ({ name: trimmed, highlighted: false, rest }),
                onSome: (end) => ({
                  name: String.slice(0, end)(trimmed),
                  highlighted: false,
                  rest: [
                    { ...text, value: String.slice(end)(trimmed) },
                    ...rest,
                  ],
                }),
              }),
            ),
          );
        },
      }),
      Match.orElse(() => Option.none<Named>()),
    );
  });

const trimStart = (
  inlines: ReadonlyArray<Markdown.Inline>,
): ReadonlyArray<Markdown.Inline> =>
  Option.match(Array.head(inlines), {
    onNone: () => inlines,
    onSome: (first) => {
      if (!Predicate.isTagged(first, 'Text')) return inlines;
      const value = String.trimStart(first.value);

      return value === ''
        ? Array.drop(inlines, 1)
        : [{ ...first, value }, ...Array.drop(inlines, 1)];
    },
  });

const entriesOf = (
  list: Markdown.Block,
): Result.Result<ReadonlyArray<TreeEntry>, string> => {
  if (!Predicate.isTagged(list, 'List') || list.isOrdered)
    return Result.fail(NOT_A_LIST);

  const entries: Array<TreeEntry> = [];

  for (const item of list.items) {
    const [label, ...nested] = item.blocks;

    if (label === undefined || !Predicate.isTagged(label, 'Paragraph'))
      return Result.fail(NOT_A_LIST);

    const named = nameOf(label.content);

    if (Option.isNone(named) || named.value.name === '')
      return Result.fail(
        'Each `FileTree` entry starts with a file or folder name.',
      );

    if (nested.length > 1) return Result.fail(NOT_A_LIST);

    const children = Option.match(Array.head(nested), {
      onNone: () => Result.succeed<ReadonlyArray<TreeEntry>>([]),
      onSome: entriesOf,
    });

    if (Result.isFailure(children)) return children;
    const { name, highlighted, rest } = named.value;
    const isFolder = String.endsWith('/')(name) || nested.length > 0;

    entries.push({
      kind:
        name === '...' || name === '…'
          ? 'placeholder'
          : isFolder
            ? 'folder'
            : 'file',
      name: String.replace(/\/$/u, '')(name),
      highlighted,
      comment: trimStart(rest),
      children: children.success,
    });
  }

  return Result.succeed(entries);
};

/** A `FileTree`'s entries from the blocks it holds, or why they aren't one. */
export const treeOf = (blocks: ReadonlyArray<Markdown.Block>) =>
  blocks.length === 1 && blocks[0] !== undefined
    ? entriesOf(blocks[0])
    : Result.fail(NOT_A_LIST);

/** Each tree entry's island, as the site's views draw it. */
export const ENTRY_ISLAND = 'FileTreeEntry';

/**
 * A tree's entries as islands the site's views draw: each holds its comment
 * as a paragraph, when it has one, then its children.
 */
export const treeIslands = (
  entries: ReadonlyArray<TreeEntry>,
): ReadonlyArray<Markdown.Block> =>
  Array.map(entries, (entry): Markdown.Block => ({
    // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-construction -- effect/ui's Markdown nodes are interfaces with no constructor
    _tag: 'Island',
    name: ENTRY_ISLAND,
    attributes: {
      kind: entry.kind,
      name: entry.name,
      highlighted: entry.highlighted ? 'true' : '',
      comment: entry.comment.length === 0 ? '' : 'true',
    },
    blocks: [
      ...(entry.comment.length === 0
        ? []
        : [{ _tag: 'Paragraph' as const, content: entry.comment }]),
      ...treeIslands(entry.children),
    ],
  }));

const TONES: ReadonlyArray<readonly [RegExp, FileIconName, string]> = [
  [/\.(?:[cm]?tsx?)$/u, 'file-code', 'ts'],
  [/\.(?:[cm]?jsx?)$/u, 'file-code', 'js'],
  [/(?:^|\.)lock(?:b)?$|\.lockb$|^\.env/u, 'file-lock', 'lock'],
  [/\.(?:jsonc?|ya?ml|toml|xml|csv)$/u, 'file-data', 'data'],
  [/\.(?:mdx?|txt|rst)$|^(?:README|LICENSE|CHANGELOG)/u, 'file-text', 'text'],
  [/\.(?:s?css|less)$/u, 'file-code', 'css'],
  [/\.(?:html?|vue|svelte|astro)$/u, 'file-code', 'html'],
  [/\.(?:png|jpe?g|gif|svg|webp|avif|ico)$/u, 'file-image', 'image'],
  [
    /\.(?:rs|go|py|rb|java|kt|swift|c|h|cpp|cs|sh|nix|sql|zig|lua)$|^Dockerfile$/u,
    'file-code',
    'code',
  ],
];

/** A file's icon and color by its name. */
export const fileIconOf = (name: string) =>
  Array.findFirst(TONES, ([pattern]) => pattern.test(name)).pipe(
    Option.map(([, icon, tone]) => ({ icon, tone })),
    Option.getOrElse(() => ({ icon: 'file' as const, tone: 'plain' })),
  );
