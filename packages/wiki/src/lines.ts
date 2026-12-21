import { Array, Option, pipe, String } from 'effect';

/** One line of a page's prose: its 1-based number and its text. */
export interface Line {
  readonly line: number;
  readonly text: string;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/u;

/**
 * The lines of a page outside its frontmatter and fenced code blocks, with
 * inline code removed, so a check never reads code as prose.
 */
export const proseLines = (source: string): ReadonlyArray<Line> => {
  const lines = String.split(source, /\r\n|\n|\r/u);

  const frontmatterEnd =
    lines[0] === '---'
      ? Option.getOrElse(
          Array.findFirstIndex(
            lines,
            (text, index) => index > 0 && text === '---',
          ),
          () => -1,
        )
      : -1;

  let fence: { readonly char: string; readonly length: number } | undefined;
  const kept: Array<Line> = [];

  for (const [index, text] of lines.entries()) {
    if (index <= frontmatterEnd) continue;
    const marker = FENCE.exec(text)?.[1];

    if (fence === undefined && marker !== undefined) {
      fence = { char: String.slice(0, 1)(marker), length: marker.length };
      continue;
    }

    if (fence !== undefined) {
      if (
        marker !== undefined &&
        String.startsWith(fence.char)(marker) &&
        marker.length >= fence.length
      )
        fence = undefined;
      continue;
    }

    kept.push({
      line: index + 1,
      text: String.replaceAll(/(`+)(?:(?!\1)[\s\S])*?\1/gu, '')(text),
    });
  }

  return kept;
};

/** The first prose line holding `needle`, for a problem's line number. */
export const lineOf = (source: string, needle: string) =>
  pipe(
    Array.findFirst(proseLines(source), ({ text }) =>
      String.includes(needle)(text),
    ),
    Option.map(({ line }) => line),
    Option.getOrUndefined,
  );
