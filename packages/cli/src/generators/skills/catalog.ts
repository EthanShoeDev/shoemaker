import { SKILL_ROOTS } from '../openspec/roots.ts';

const AGENTS_ONLY = ['.agents/skills'] as const;

// Every skill sync can write. `kit`: Kit Langton's, vendored from his site by
// scripts/update-agent-skills.ts; the rest are their packages' own.
// Kit's `swarm` is left out: it needs his Code Mode harness. `asked`: only when
// the config's `skills` names it, for general advice a capable model has.
export const skillCatalog = {
  'api-design': { source: 'kit', roots: SKILL_ROOTS, when: 'asked' },
  'catch-up': { source: 'kit', roots: SKILL_ROOTS, when: 'always' },
  decisions: { source: 'kit', roots: SKILL_ROOTS, when: 'always' },
  effect: { source: 'kit', roots: SKILL_ROOTS, when: 'always' },
  'first-principles': { source: 'kit', roots: SKILL_ROOTS, when: 'asked' },
  'pr-brief': { source: 'kit', roots: SKILL_ROOTS, when: 'always' },
  // Claude Code has a built-in skill of this name, which a project one hides.
  simplify: { source: 'kit', roots: AGENTS_ONLY, when: 'always' },
  board: {
    source: 'board',
    roots: SKILL_ROOTS,
    when: { dependency: 'shoemaker-board' },
  },
  secrets: {
    source: 'alchemy',
    roots: SKILL_ROOTS,
    when: { secrets: 'infisical' },
  },
  wiki: {
    source: 'wiki',
    roots: SKILL_ROOTS,
    when: { dependency: 'shoemaker-wiki' },
  },
} as const;

export type SkillName = keyof typeof skillCatalog;
