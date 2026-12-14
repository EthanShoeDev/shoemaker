import { Array, Effect, Record, String } from 'effect';

import { matchesAny } from './glob.ts';
import type { Repo } from './repo.ts';

// In-memory Repo for tests: path -> contents.
export const makeMemoryRepo = (
  files: Readonly<Record<string, string>>,
  root = '/repo',
): Repo => ({
  root,
  name: Array.lastNonEmpty(String.split(root, '/')),
  read: (file) => Effect.succeed(files[file]),
  exists: (file) =>
    Effect.succeed(
      Record.has(files, file) ||
        Array.some(Record.keys(files), String.startsWith(`${file}/`)),
    ),
  glob: (pattern) =>
    Effect.succeed(
      Array.sort(
        Array.filter(Record.keys(files), (f) => matchesAny(f, [pattern])),
        String.Order,
      ),
    ),
});
