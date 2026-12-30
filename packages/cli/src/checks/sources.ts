import { Array, Effect } from 'effect';

import type { Repo } from '../engine/repo.ts';

const SOURCES = '**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts,vue,svelte}';

// Not project code: vendored references, generated output, agent bundles.
const NOT_PROJECT =
  /(?:^|\/)(?:node_modules|dist|\.turbo|\.git|docs\/cloned-repos-as-docs|submodules|vendor|\.agents|\.claude|\.cursor|\.opencode|\.output|\.nitro|\.next|\.expo|build|coverage|ios|android)\//u;

// Project source files (JS/TS family), skipping vendored trees; the glob
// already leaves out what git ignores.
export const sourceFiles = (repo: Repo) =>
  Effect.map(
    repo.glob(SOURCES),
    Array.filter(
      (file) =>
        !NOT_PROJECT.test(`/${file}`) && !/\.gen\.|\.d\.ts$/u.test(file),
    ),
  );
