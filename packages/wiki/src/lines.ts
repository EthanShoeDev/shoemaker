import { Array, Option, pipe, String } from 'effect';

/** One line of a page's prose: its 1-based number and its text. */
export interface Line {
  readonly line: number;
  readonly text: string;
}

interface Fence {
  readonly char: string;
  readonly length: number;
  readonly quotes: number;
  readonly items: number;
}

/** Where the text of a list item starts, and how many quotes it is in. */
interface ListItem {
  readonly column: number;
  readonly quotes: number;
}

// The info string of a backtick fence has no backtick: "```a```" is inline.
const FENCE = /^(`{3,}(?!.*`)|~{3,})(.*)$/u;
const LIST_ITEM = /^(?:[*+-]|\d{1,9}[.)])(?: {1,4}(?=\S)| |$)/u;
const PREFIX = /^[\s>]*/u;

const quotesIn = (prefix: string) => String.split(prefix, '>').length - 1;

const frontmatterEnd = (lines: ReadonlyArray<string>) =>
  lines[0] === '---'
    ? Option.getOrElse(
        Array.findFirstIndex(
          lines,
          (text, index) => index > 0 && text === '---',
        ),
        () => -1,
      )
    : -1;

/**
 * Splits a page's body into the lines outside fenced code blocks and the line
 * of each fence that opens with a language. A fence may sit in a list item or
 * a quote, as in the parsed document, which holds no line numbers.
 */
const scan = (source: string) => {
  const lines = String.split(source, /\r\n|\n|\r/u);
  const start = frontmatterEnd(lines) + 1;
  const outside: Array<Line> = [];
  const fences: Array<number> = [];
  let items: ReadonlyArray<ListItem> = [];
  let open: Fence | undefined;

  for (const [index, line] of lines.entries()) {
    if (index < start) continue;
    const prefix = PREFIX.exec(line)?.[0] ?? '';
    const quotes = quotesIn(prefix);
    // A quote's marker takes the space after it.
    const quoted = /^.*> ?/u.exec(prefix)?.[0].length ?? 0;
    let column = prefix.length;
    let text = String.slice(column)(line);

    items = Array.filter(
      items,
      (item) =>
        (text === '' || column >= item.column) &&
        quotesIn(String.slice(0, item.column)(prefix)) === item.quotes,
    );

    // A fence also ends with the list item or quote it is in.
    if (
      open !== undefined &&
      quotes >= open.quotes &&
      items.length >= open.items
    ) {
      const [, marker = '', info = ''] = FENCE.exec(text) ?? [];

      if (
        quotes === open.quotes &&
        column - Math.max(quoted, items.at(-1)?.column ?? 0) <= 3 &&
        String.startsWith(open.char)(marker) &&
        marker.length >= open.length &&
        String.trim(info) === ''
      )
        open = undefined;
      continue;
    }

    open = undefined;
    let base = Math.max(quoted, items.at(-1)?.column ?? 0);

    while (column - base <= 3) {
      const marker = LIST_ITEM.exec(text)?.[0];

      if (marker === undefined) break;
      column += marker.length;
      text = String.slice(marker.length)(text);
      base = text === '' ? column + 1 : column;
      items = Array.append(items, { column: base, quotes });
    }

    const [, marker, info = ''] = FENCE.exec(text) ?? [];

    if (marker !== undefined && column - base <= 3) {
      open = {
        char: String.slice(0, 1)(marker),
        length: marker.length,
        quotes,
        items: items.length,
      };

      if (String.trim(info) !== '') fences.push(index + 1);
      continue;
    }

    outside.push({ line: index + 1, text: line });
  }

  return { outside, fences };
};

/**
 * The lines of a page outside its frontmatter and fenced code blocks, with
 * inline code removed, so a check never reads code as prose.
 */
export const proseLines = (source: string): ReadonlyArray<Line> =>
  Array.map(scan(source).outside, ({ line, text }) => ({
    line,
    text: String.replaceAll(/(`+)(?:(?!\1)[\s\S])*?\1/gu, '')(text),
  }));

/** The line of each fence that opens with a language, in source order. */
export const fenceLines = (source: string): ReadonlyArray<number> =>
  scan(source).fences;

/** The first prose line holding `needle`, for a problem's line number. */
export const lineOf = (source: string, needle: string) =>
  pipe(
    Array.findFirst(proseLines(source), ({ text }) =>
      String.includes(needle)(text),
    ),
    Option.map(({ line }) => line),
    Option.getOrUndefined,
  );
