import { Array, Option, pipe, Result, String } from 'effect';

/** How a line of a code block is marked. */
export type LineMark = 'mark' | 'ins' | 'del';

/** The window a code block sits in. */
export type Frame = 'editor' | 'terminal' | 'plain';

/** A code block as the site draws it, from its fence's language and options. */
export interface Fence {
  /** The language its code is highlighted in. */
  readonly language: string;
  /** Its code, without a diff's `+` and `-` columns. */
  readonly code: string;
  readonly title: Option.Option<string>;
  readonly frame: Frame;
  /** Each line's mark, by its index from 0. */
  readonly marks: ReadonlyArray<LineMark | undefined>;
  /** Text marked wherever it occurs. */
  readonly texts: ReadonlyArray<string>;
}

const TERMINALS: ReadonlyArray<string> = ['sh', 'bash', 'shell', 'console'];

/** A fence holding a Mermaid diagram, which takes no options. */
export const DIAGRAM_LANGUAGE = 'mermaid';

// One option: `key="text"`, `key={ranges}`, `{ranges}` or `"text"`.
const OPTION =
  /\s*(?:(?<key>[A-Za-z]+)=(?:"(?<keyText>(?:[^"\\]|\\.)*)"|\{(?<keyRanges>[^}]*)\})|\{(?<ranges>[^}]*)\}|"(?<text>(?:[^"\\]|\\.)*)")/uy;

const unescape = String.replaceAll(/\\(.)/gu, '$1');

const OPTIONS_HELP =
  'A fence takes `title="…"`, line ranges `{1,3-5}`, `ins={…}`, `del={…}`, quoted text to mark, and `lang="…"` on a `diff` fence.';

/** The 0-based lines `1,3-5` names, or why it can't be read. */
const linesOf = (ranges: string) => {
  const parts = Array.filter(
    Array.map(String.split(ranges, ','), String.trim),
    String.isNonEmpty,
  );

  const lines: Array<number> = [];

  for (const part of parts) {
    const match = /^(\d+)(?:-(\d+))?$/u.exec(part);
    const from = Number(match?.[1]);
    const to = match?.[2] === undefined ? from : Number(match[2]);

    if (match === null || from < 1 || to < from)
      return Result.fail(
        `\`{${ranges}}\` is not a list of lines such as \`{1,3-5}\`.`,
      );

    for (let line = from; line <= to; line += 1) lines.push(line - 1);
  }

  return Result.succeed(lines);
};

interface Options {
  readonly title: Option.Option<string>;
  readonly lang: Option.Option<string>;
  readonly mark: ReadonlyArray<number>;
  readonly ins: ReadonlyArray<number>;
  readonly del: ReadonlyArray<number>;
  readonly texts: ReadonlyArray<string>;
}

const optionsOf = (meta: string): Result.Result<Options, string> => {
  let title = Option.none<string>();
  let lang = Option.none<string>();
  const mark: Array<number> = [];
  const ins: Array<number> = [];
  const del: Array<number> = [];
  const texts: Array<string> = [];
  let at = 0;

  while (String.isNonEmpty(String.trim(String.slice(at)(meta)))) {
    OPTION.lastIndex = at;
    const match = OPTION.exec(meta);
    const groups = match?.groups;

    if (match === null || groups === undefined)
      return Result.fail(
        `Unknown code block option \`${String.trim(String.slice(at)(meta))}\`. ${OPTIONS_HELP}`,
      );

    at = OPTION.lastIndex;
    const { key, keyText, keyRanges, ranges, text } = groups;

    if (text !== undefined) {
      texts.push(unescape(text));
      continue;
    }

    const lines = linesOf(ranges ?? keyRanges ?? '');

    if (ranges !== undefined) {
      if (Result.isFailure(lines)) return Result.fail(lines.failure);
      mark.push(...lines.success);
      continue;
    }

    if ((key === 'ins' || key === 'del') && keyRanges !== undefined) {
      if (Result.isFailure(lines)) return Result.fail(lines.failure);
      (key === 'ins' ? ins : del).push(...lines.success);
      continue;
    }

    if (key === 'title' && keyText !== undefined) {
      title = Option.some(unescape(keyText));
      continue;
    }

    if (key === 'lang' && keyText !== undefined) {
      lang = Option.some(unescape(keyText));
      continue;
    }

    return Result.fail(
      `Unknown code block option \`${String.trim(match[0])}\`. ${OPTIONS_HELP}`,
    );
  }

  return Result.succeed({ title, lang, mark, ins, del, texts });
};

/**
 * A fenced block's frame, marks and the code it highlights, or why its
 * options are wrong. A `diff` fence with `lang` highlights the code under its
 * `+` and `-` column in that language and marks those lines.
 */
export const fenceOf = (
  language: string,
  meta: string,
  value: string,
): Result.Result<Fence, string> =>
  Result.flatMap(optionsOf(meta), (options) => {
    if (language === DIAGRAM_LANGUAGE && String.isNonEmpty(String.trim(meta)))
      return Result.fail('A `mermaid` fence takes no options.');

    if (Option.isSome(options.lang) && language !== 'diff')
      return Result.fail('`lang="…"` goes on a `diff` fence.');

    const lines = String.split(value, '\n');
    const diff = language === 'diff' && Option.isSome(options.lang);

    const diffMarks = Array.map(lines, (line): LineMark | undefined => {
      if (!diff) return undefined;

      if (String.startsWith('+')(line)) return 'ins';

      return String.startsWith('-')(line) ? 'del' : undefined;
    });

    const code = diff
      ? Array.join(
          Array.map(lines, (line) =>
            /^[+\- ]/u.test(line) ? String.slice(1)(line) : line,
          ),
          '\n',
        )
      : value;

    const marks = Array.map(diffMarks, (mark, index): LineMark | undefined => {
      if (Array.contains(options.ins, index)) return 'ins';

      if (Array.contains(options.del, index)) return 'del';

      if (Array.contains(options.mark, index)) return 'mark';

      return mark;
    });

    return Result.succeed({
      language: pipe(
        options.lang,
        Option.getOrElse(() => language),
      ),
      code,
      title: options.title,
      frame: Array.contains(TERMINALS, language)
        ? 'terminal'
        : Option.isSome(options.title)
          ? 'editor'
          : 'plain',
      marks,
      texts: options.texts,
    });
  });
