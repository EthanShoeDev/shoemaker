import { Array } from 'effect';

import { matchesAny } from '../engine/glob.ts';
import type { Plan } from '../engine/plan.ts';
import { SKILL_PRUNE } from '../generators/openspec/roots.ts';
import { fail, pass } from './shared.ts';

const FIX =
  "sync rewrites the skills it writes: put the repo's own rule in AGENTS.md's Project notes, or turn the skill off under `skills` in shoemaker.config.ts, then `shoemaker sync --force <path>`";

// A skill sync writes that someone edited (or that differs and sync never
// wrote): the next sync would fight it, and an agent reads the edit as the
// vendored text.
export const skillCopyFindings = (plan: Plan) => {
  const skills = Array.filter(plan.files, (file) =>
    matchesAny(file.path, SKILL_PRUNE),
  );

  if (skills.length === 0) return [];

  const edited = Array.filter(
    skills,
    (file) => file.action === 'conflict' || file.action === 'untracked',
  );

  return edited.length === 0
    ? [pass('every skill sync writes is as it wrote it')]
    : Array.map(edited, (file) =>
        fail(
          file.action === 'conflict'
            ? 'skill edited since sync wrote it'
            : 'skill differs from the one sync writes',
          { path: file.path, fix: FIX },
        ),
      );
};
