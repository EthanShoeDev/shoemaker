import { Array, String } from 'effect';

import { proseLines } from './lines.ts';
import { fileOf, type Page, type Problem } from './pages.ts';

/**
 * Phrases about how a page was written rather than about the project: the
 * assistant that wrote it, the person it wrote for, another session, a
 * review round. A repo adds its own in `wiki/wiki.config.ts`.
 */
export const DEFAULT_BANNED_PHRASES: ReadonlyArray<RegExp> = [
  /\b(?:claude|chatgpt|codex|copilot|gemini)\b/iu,
  /\bthe assistant\b/iu,
  /\bthe user\b/iu,
  /\b(?:another|a previous|an earlier|the last|the next|this) (?:agent )?session\b/iu,
  /\breview round\b|\bround of review\b/iu,
];

/** Link URLs aren't prose: a repo's URL may well name the assistant. */
const withoutUrls = (text: string) =>
  String.replaceAll(/\]\([^)]*\)|<[a-z][a-z0-9+.-]*:[^>]*>/giu, ']')(text);

/** Prose that matches a banned phrase. Code and link URLs are exempt. */
export const checkProse = (
  pages: ReadonlyArray<Page>,
  extra: ReadonlyArray<RegExp>,
): ReadonlyArray<Problem> => {
  const banned = [...DEFAULT_BANNED_PHRASES, ...extra];

  return Array.flatMap(pages, (page) =>
    Array.flatMap(proseLines(page.source), ({ line, text }) =>
      Array.flatMap(banned, (pattern): ReadonlyArray<Problem> => {
        const match = pattern.exec(withoutUrls(text));

        return match === null
          ? []
          : [
              {
                file: fileOf(page),
                line,
                message: `"${match[0]}" is about how the page was written, not about the project. Say what is true of the project, or put a name in inline code.`,
              },
            ];
      }),
    ),
  );
};
