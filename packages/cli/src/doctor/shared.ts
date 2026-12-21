import { Array, Effect, Order, Record } from 'effect';

import {
  allManifests,
  readWorkspace,
  type Manifest,
} from '../checks/workspace.ts';
import type { Repo } from '../engine/repo.ts';
import type { Finding } from './types.ts';

interface Extra {
  readonly fix?: string;
  readonly path?: string;
}

export const pass = (message: string, path?: string): Finding =>
  path === undefined ? { ok: true, message } : { ok: true, message, path };

export const fail = (message: string, extra: Extra = {}): Finding => ({
  ok: false,
  message,
  ...extra,
});

// Root plus workspace manifests; a repo without a root package.json has none.
export const manifestsOf = Effect.fnUntraced(function* (repo: Repo) {
  const workspace = yield* readWorkspace(repo);

  return workspace === undefined ? [] : allManifests(workspace);
});

export const scriptsOf = (manifests: ReadonlyArray<Manifest>) =>
  Array.flatMap(manifests, (manifest) =>
    Array.map(
      Record.toEntries(manifest.pkg.scripts ?? {}),
      ([name, command]) => ({
        manifest,
        name,
        command,
      }),
    ),
  );

// `a, b, c and 4 more`.
export const listSome = (items: ReadonlyArray<string>, max = 5) =>
  items.length <= max
    ? Array.join(items, ', ')
    : `${Array.join(items.slice(0, max), ', ')} and ${items.length - max} more`;

export const OXLINT_RC = ['**/.oxlintrc.json', '**/.oxlintrc.jsonc'];
export const OXFMT_RC = ['**/.oxfmtrc.json', '**/.oxfmtrc.jsonc'];

export const globAll = Effect.fnUntraced(function* (
  repo: Repo,
  patterns: ReadonlyArray<string>,
) {
  const found = new Set<string>();

  yield* Effect.forEach(
    patterns,
    Effect.fnUntraced(function* (pattern) {
      for (const file of yield* repo.glob(pattern)) found.add(file);
    }),
    { concurrency: 1, discard: true },
  );

  return Array.sort(found, Order.String);
});
