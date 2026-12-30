import { Array, Option, Predicate, Result } from 'effect';
import type { Markdown } from 'effect/ui/html';

import { DIAGRAM_LANGUAGE, fenceOf } from './code.ts';
import { diagramOf } from './diagrams.ts';
import { treeOf } from './filetree.ts';
import { fenceLines, proseLines } from './lines.ts';
import { fileOf, nodesOf, type Page, type Problem } from './pages.ts';

const isIsland =
  (name: string) =>
  (node: Markdown.Block | Markdown.Inline): node is Markdown.Island =>
    Predicate.isTagged(node, 'Island') && node.name === name;

/** The problem `messageOf` finds in each `:::name` of a page, with its line. */
const checkIslands = (
  page: Page,
  name: string,
  messageOf: (island: Markdown.Island) => string | undefined,
): ReadonlyArray<Problem> => {
  const opening = new globalThis.RegExp(`^\\s*:{3,}${name}\\b`, 'u');

  const lines = Array.flatMap(proseLines(page.source), ({ line, text }) =>
    opening.test(text) ? [line] : [],
  );

  const islands = Array.filter(nodesOf(page.document), (node) =>
    isIsland(name)(node),
  );

  return Array.flatMap(islands, (island, index) => {
    const message = messageOf(island);

    return message === undefined
      ? []
      : [{ file: fileOf(page), line: lines[index], message }];
  });
};

// The reader's choice is a label, so a second tab with it can't be opened.
const tabsProblem = ({ blocks }: Markdown.Island) => {
  const labels = Array.map(
    Array.filter(blocks, isIsland('Tab')),
    (tab) => tab.attributes.label,
  );

  return Array.findFirst(
    labels,
    (label, index) => labels.indexOf(label) !== index,
  ).pipe(
    Option.map(
      (label) => `Two tabs in one \`Tabs\` have the label "${label}".`,
    ),
    Option.getOrUndefined,
  );
};

/**
 * Code blocks whose options are wrong, diagrams that don't render, file trees
 * that aren't one list and tabs that share a label, with their lines.
 */
export const checkBlocks = (
  pages: ReadonlyArray<Page>,
): ReadonlyArray<Problem> =>
  Array.flatMap(pages, (page) => {
    const file = fileOf(page);
    const nodes = nodesOf(page.document);
    const fences = fenceLines(page.source);

    const codeBlocks = Array.flatMap(nodes, (node) =>
      Predicate.isTagged(node, 'CodeBlock') && Option.isSome(node.language)
        ? [{ ...node, language: node.language.value }]
        : [],
    );

    const code = Array.flatMap(
      codeBlocks,
      (block, index): ReadonlyArray<Problem> => {
        const line = fences[index];
        const meta = Option.getOrElse(block.meta, () => '');
        const fence = fenceOf(block.language, meta, block.value);

        if (Result.isFailure(fence))
          return [{ file, line, message: fence.failure }];

        if (block.language !== DIAGRAM_LANGUAGE) return [];
        const diagram = diagramOf(block.value, 'check');

        return Result.isFailure(diagram)
          ? [{ file, line, message: diagram.failure }]
          : [];
      },
    );

    return [
      ...code,
      ...checkIslands(page, 'FileTree', ({ blocks }) =>
        Result.match(treeOf(blocks), {
          onFailure: (message) => message,
          onSuccess: () => undefined,
        }),
      ),
      ...checkIslands(page, 'Tabs', tabsProblem),
    ];
  });
