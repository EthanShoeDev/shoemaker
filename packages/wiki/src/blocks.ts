import { Array, Option, Predicate, Result, String } from 'effect';

import { DIAGRAM_LANGUAGE, fenceOf } from './code.ts';
import { diagramOf } from './diagrams.ts';
import { treeOf } from './filetree.ts';
import { proseLines } from './lines.ts';
import { fileOf, nodesOf, type Page, type Problem } from './pages.ts';

const FENCE = /^\s*(`{3,}|~{3,})(.*)$/u;

/** The line of each fence that opens with a language, in source order. */
const fenceLines = (source: string) => {
  const lines: Array<number> = [];
  let open: string | undefined;

  for (const [index, text] of String.split(source, /\r\n|\n|\r/u).entries()) {
    const match = FENCE.exec(text);

    if (match === null) continue;
    const [, marker = '', info = ''] = match;

    if (open === undefined) {
      open = marker;

      if (String.isNonEmpty(String.trim(info))) lines.push(index + 1);
    } else if (
      String.startsWith(String.slice(0, 1)(open))(marker) &&
      marker.length >= open.length &&
      String.isEmpty(String.trim(info))
    ) {
      open = undefined;
    }
  }

  return lines;
};

/** The line of each `:::FileTree` in source order. */
const treeLines = (source: string) =>
  Array.flatMap(proseLines(source), ({ line, text }) =>
    /^\s*:{3,}FileTree\b/u.test(text) ? [line] : [],
  );

/**
 * Code blocks whose options are wrong, diagrams that don't render and file
 * trees that aren't one list, with their lines.
 */
export const checkBlocks = (
  pages: ReadonlyArray<Page>,
): ReadonlyArray<Problem> =>
  Array.flatMap(pages, (page) => {
    const file = fileOf(page);
    const nodes = nodesOf(page.document);
    const fences = fenceLines(page.source);
    const trees = treeLines(page.source);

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

    const fileTrees = Array.filter(
      nodes,
      (node) => Predicate.isTagged(node, 'Island') && node.name === 'FileTree',
    );

    const treeProblems = Array.flatMap(
      fileTrees,
      (node, index): ReadonlyArray<Problem> => {
        if (!Predicate.isTagged(node, 'Island')) return [];
        const tree = treeOf(node.blocks);

        return Result.isFailure(tree)
          ? [{ file, line: trees[index], message: tree.failure }]
          : [];
      },
    );

    return [...code, ...treeProblems];
  });
