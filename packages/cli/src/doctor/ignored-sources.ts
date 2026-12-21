import { Array, Effect, String } from 'effect';

import { runCapture } from '../engine/process.ts';
import type { Repo } from '../engine/repo.ts';
import { fail, pass } from './shared.ts';
import type { DoctorCheck } from './types.ts';

const TS_PATHSPECS = ['ts', 'tsx', 'mts', 'cts'];

// Ignored folders the root tsconfig already leaves out: dependencies,
// dot-folders (.external among them) and build output.
const SKIPPED = /^(?:node_modules|dist|tmp|coverage|build)$/u;

const lines = (text: string) =>
  Array.filter(String.split(text, '\n'), (line) => line !== '');

const git = (repo: Repo, args: ReadonlyArray<string>) =>
  runCapture('git', args, repo.root);

// Git's own reading of every ignore rule. A wholly ignored folder is listed
// once, as `dir/`, so a clone's contents are never listed.
export const ignoredSourceDirs = Effect.fnUntraced(function* (repo: Repo) {
  const listed = yield* git(repo, [
    'ls-files',
    '--others',
    '--ignored',
    '--exclude-standard',
    '--directory',
  ]);

  // Outside a git repo, or without git, nothing is ignored.
  if (listed.code !== 0) return undefined;

  const listedDirs = Array.map(
    Array.filter(lines(listed.stdout), String.endsWith('/')),
    String.slice(0, -1),
  );

  // An untracked folder holding only ignored ones is listed too: name the
  // ignored folder, not its parent.
  const dirs = Array.filter(
    listedDirs,
    (dir) =>
      !Array.some(
        String.split(dir, '/'),
        (segment) => String.startsWith('.')(segment) || SKIPPED.test(segment),
      ) &&
      !Array.some(listedDirs, (other) => String.startsWith(`${dir}/`)(other)),
  );

  return yield* Effect.filter(
    dirs,
    Effect.fnUntraced(function* (dir) {
      const sources = yield* git(repo, [
        'ls-files',
        '--others',
        '--ignored',
        '--exclude-standard',
        '--',
        ...Array.map(TS_PATHSPECS, (ext) => `:(glob)${dir}/**/*.${ext}`),
      ]);

      return sources.code === 0 && lines(sources.stdout).length > 0;
    }),
    { concurrency: 4 },
  );
});

// The root tsconfig includes every folder and ignores .gitignore, so an
// ignored clone of someone else's TypeScript is typechecked and linted on
// this machine only, where CI never sees it.
export const ignoredSources: DoctorCheck = {
  id: 'ignored-sources',
  description: 'Gitignored TypeScript lives in .external/',
  run: Effect.fnUntraced(function* (repo) {
    const dirs = yield* ignoredSourceDirs(repo);

    if (dirs === undefined) return [];

    if (dirs.length === 0) {
      return [pass('no gitignored TypeScript outside .external/')];
    }

    return Array.map(dirs, (dir) =>
      fail(
        `${dir} is gitignored and holds TypeScript the root typecheck and lint read on this machine only`,
        {
          path: dir,
          fix: `move it into .external/ (gitignore .external/), which tsc and oxlint skip`,
        },
      ),
    );
  }),
};
