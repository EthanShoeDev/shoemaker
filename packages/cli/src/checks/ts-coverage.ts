import { Array, Effect, Result, String } from 'effect';

import { runCapture } from '../engine/process.ts';
import type { Repo } from '../engine/repo.ts';
import type { RepoCheck } from './types.ts';
import { dirOf } from './workspace.ts';

const TS_FILES = '**/*.{ts,tsx,mts,cts}';

// Repo-relative POSIX paths, from the absolute paths tsc prints.
const relativeTo = (root: string) => {
  const prefix = `${String.replaceAll('\\', '/')(root)}/`;

  return (file: string) => {
    const normalized = String.replaceAll('\\', '/')(String.trim(file));

    return String.startsWith(prefix)(normalized)
      ? String.slice(prefix.length)(normalized)
      : undefined;
  };
};

// The tsconfig expected to cover a file: the nearest one above it.
const owner = (dirs: ReadonlyArray<string>, file: string) =>
  Array.reduce(dirs, '', (best, dir) =>
    dir.length > best.length && String.startsWith(`${dir}/`)(file) ? dir : best,
  );

const tsconfigPath = (dir: string) =>
  dir === '' ? 'tsconfig.json' : `${dir}/tsconfig.json`;

// The compiler decides what a tsconfig includes, so its implicit rules
// (node_modules, dot-folders, extensions) are never reimplemented here.
// `--listFilesOnly` resolves imports but does not typecheck.
const listed = Effect.fnUntraced(function* (repo: Repo, dir: string) {
  const { code, stdout, stderr } = yield* runCapture(
    'bun',
    ['x', '--no-install', 'tsc', '-p', tsconfigPath(dir), '--listFilesOnly'],
    repo.root,
  );

  // TS18003: the tsconfig matches no file, which covers nothing but is fine.
  const empty = String.includes('TS18003')(`${stdout}${stderr}`);

  return empty
    ? { dir, code: 0, stdout: '', stderr: '' }
    : { dir, code, stdout, stderr };
});

export const coverage = Effect.fnUntraced(function* (repo: Repo) {
  const [files, tsconfigs] = yield* Effect.all(
    [repo.glob(TS_FILES), repo.glob('**/tsconfig.json')],
    { concurrency: 2 },
  );

  // Each tsconfig's folder, '' for the root's.
  const dirs = Array.map(tsconfigs, dirOf);

  const runs = yield* Effect.forEach(dirs, (dir) => listed(repo, dir), {
    concurrency: 4,
  });

  const failed = Array.filter(runs, (run) => run.code !== 0);
  const relative = relativeTo(repo.root);

  const covered = new Set(
    Array.flatMap(runs, (run) =>
      Array.filterMap(String.split(run.stdout, '\n'), (line) => {
        const file = relative(line);

        return file === undefined ? Result.failVoid : Result.succeed(file);
      }),
    ),
  );

  const uncovered = Array.map(
    Array.filter(files, (file) => !covered.has(file)),
    (file) => ({ file, tsconfig: tsconfigPath(owner(dirs, file)) }),
  );

  return { failed, covered, uncovered };
});

export const tsCoverageCheck: RepoCheck = {
  name: 'ts-coverage',
  description: 'every TypeScript file is included by some tsconfig',
  run: Effect.fnUntraced(function* (repo) {
    const { failed, uncovered } = yield* coverage(repo);

    const failures = Array.map(failed, (run) =>
      run.code === -1
        ? 'bun is not on PATH'
        : `${tsconfigPath(run.dir)}: tsc failed\n${String.trim(`${run.stdout}\n${run.stderr}`)}`,
    );

    const lines = Array.map(
      uncovered,
      ({ file, tsconfig }) => `  ${file} (expected in ${tsconfig})`,
    );

    if (failures.length === 0 && lines.length === 0) {
      return {
        ok: true,
        report: 'every TypeScript file is typechecked',
        fixes: [],
      };
    }

    const report = [
      ...failures,
      ...(lines.length > 0
        ? [`${lines.length} TypeScript file(s) no tsconfig includes:`, ...lines]
        : []),
    ];

    return { ok: false, report: Array.join(report, '\n'), fixes: [] };
  }),
};
