import { Array, Effect, pipe, String } from 'effect';

import type { Repo } from '../engine/repo.ts';

const SOURCES = '**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts,vue,svelte}';

// Not project code: vendored references, generated output, agent bundles.
const NOT_PROJECT =
  /(?:^|\/)(?:node_modules|dist|\.turbo|\.git|docs\/cloned-repos-as-docs|submodules|vendor|\.agents|\.claude|\.cursor|\.opencode|\.output|\.nitro|\.next|\.expo|build|coverage|ios|android)\//u;

// Plain directory entries of .gitignore (`dist`, `/tmp/`), enough to keep
// ignored trees out of a scan without a full gitignore matcher.
export const gitignoredDirs = (gitignore: string | undefined) =>
  pipe(
    String.split(gitignore ?? '', '\n'),
    Array.map((line) => String.trim(line)),
    Array.filter((line) => /^\/?[\w.@-]+(?:\/[\w.@-]+)*\/?$/u.test(line)),
    Array.map((line) =>
      pipe(line, String.replace(/^\//u, ''), String.replace(/\/$/u, '')),
    ),
  );

export const isGitignored = (gitignore: string | undefined, file: string) =>
  pipe(
    String.split(gitignore ?? '', '\n'),
    Array.map((line) => pipe(line, String.trim, String.replace(/^\//u, ''))),
    Array.some((line) => line === file || line === `**/${file}`),
  );

// Project source files (JS/TS family), skipping vendored and ignored trees.
export const sourceFiles = Effect.fnUntraced(function* (repo: Repo) {
  const gitignore = yield* repo.read('.gitignore');
  const ignored = gitignoredDirs(gitignore);
  const matches = yield* repo.glob(SOURCES);

  return Array.filter(
    matches,
    (file) =>
      !NOT_PROJECT.test(`/${file}`) &&
      !/\.gen\.|\.d\.ts$/u.test(file) &&
      !Array.some(
        ignored,
        (dir) =>
          String.startsWith(`${dir}/`)(file) ||
          String.includes(`/${dir}/`)(file),
      ),
  );
});
