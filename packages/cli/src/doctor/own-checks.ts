import { Array, Effect } from 'effect';

import { readWorkspace } from '../checks/workspace.ts';
import type { ShoemakerConfig } from '../config/schema.ts';
import type { Repo } from '../engine/repo.ts';
import { fail, pass } from './shared.ts';

// Each `checks` entry names root scripts the repo writes itself. Turbo skips
// a task whose script is missing, so without this a check that was never
// written would pass `lint:check` silently.
export const ownCheckFindings = Effect.fnUntraced(function* (
  repo: Repo,
  config: ShoemakerConfig,
) {
  const names = Array.flatMap(config.checks ?? [], (check) =>
    check.fix === undefined ? [check.check] : [check.check, check.fix],
  );

  if (names.length === 0) return [];
  const scripts = (yield* readWorkspace(repo))?.root.pkg.scripts ?? {};

  return Array.map(names, (name) =>
    name in scripts
      ? pass(`${name} is a root script`, 'package.json')
      : fail(`${name} is in checks but not a root script`, {
          path: 'package.json',
          fix: `add a \`${name}\` script to the root package.json, or remove it from checks in shoemaker.config.ts`,
        }),
  );
});
