import { Array, Effect, PathFilter, String } from 'effect';

import { sourcesOf } from './frontmatter.ts';
import { Git } from './git.ts';
import { fileOf, type Page, type Problem } from './pages.ts';

/**
 * Whether `file` is one a source names: a glob, a file, or a folder (every
 * file under it).
 */
export const matchesSource = (source: string) => {
  const exact = PathFilter.select(source);
  const under = PathFilter.select(`${String.replace(/\/$/u, '')(source)}/**`);

  return (file: string) =>
    !PathFilter.excludes(exact, file) || !PathFilter.excludes(under, file);
};

/**
 * A page's sources that changed and were not reviewed: changed by a commit
 * after `verified` that left the page alone, or changed and not committed
 * while the page is unchanged. A commit that edits a page and its sources
 * together is its review, since `verified` can only name a commit that
 * already exists.
 */
const unreviewed = Effect.fnUntraced(function* (
  page: Page,
  verified: string,
  match: (file: string) => boolean,
) {
  const git = yield* Git;
  const file = fileOf(page);
  const changes = yield* git.changesSince(verified);
  const uncommitted = yield* git.uncommitted;

  const committed = Array.flatMap(changes, (change) =>
    Array.contains(change.files, file) ? [] : change.files,
  );

  const pending = Array.contains(uncommitted, file) ? [] : uncommitted;

  return Array.sort(
    Array.dedupe(Array.filter([...committed, ...pending], match)),
    String.Order,
  );
});

/**
 * Pages whose sources match no tracked file, that list sources without a
 * `verified` commit, whose `verified` commit this clone lacks, or whose
 * sources changed since it.
 */
export const checkSources = Effect.fnUntraced(function* (
  pages: ReadonlyArray<Page>,
  tracked: ReadonlyArray<string>,
) {
  const git = yield* Git;

  const problems = yield* Effect.forEach(
    pages,
    Effect.fnUntraced(function* (page) {
      const sources = sourcesOf(page.frontmatter);

      if (sources.length === 0) return [];
      const file = fileOf(page);
      const at = { file, line: undefined };

      const empty: Array<Problem> = Array.flatMap(sources, (source) =>
        Array.some(tracked, matchesSource(source))
          ? []
          : [
              {
                ...at,
                message: `Source "${source}" matches no file git tracks. Name the files the page describes.`,
              },
            ],
      );

      const { verified } = page.frontmatter;

      if (verified === undefined)
        return [
          ...empty,
          {
            ...at,
            message: `The page lists sources but no \`verified\` commit. Read the sources, then run \`wiki verify ${file}\`.`,
          },
        ];

      if (!(yield* git.hasCommit(verified)))
        return [
          ...empty,
          {
            ...at,
            message: `The \`verified\` commit ${verified} is not in this clone's history. Fetch more history (\`git fetch --unshallow\`, or \`fetch-depth: 0\` in CI).`,
          },
        ];

      const stale = yield* unreviewed(page, verified, (candidate) =>
        Array.some(sources, (source) => matchesSource(source)(candidate)),
      );

      return stale.length === 0
        ? empty
        : [
            ...empty,
            {
              ...at,
              message: `Sources changed since ${verified}: ${Array.join(stale, ', ')}. Read the changes (\`git diff ${verified} -- ${Array.join(stale, ' ')}\`), update the page, then run \`wiki verify ${file}\`.`,
            },
          ];
    }),
    { concurrency: 4 },
  );

  return Array.flatten(problems);
});
