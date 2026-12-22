import { Array, Record } from 'effect';

import type { GenContext, Generator } from '../../engine/types.ts';
import { SKILL_PRUNE } from '../openspec/roots.ts';
import { rootDevDependencies } from '../root/package-json.ts';
import { owned } from '../shared.ts';
import { type SkillName, skillCatalog } from './catalog.ts';
import { agentSkills } from './skills.gen.ts';

// A dependency counts once installed, or once the config adds it (the wiki
// key adds shoemaker-wiki), so the first sync writes its skill.
const isOnByDefault = (ctx: GenContext, name: SkillName) => {
  const { when } = skillCatalog[name];

  if (when === 'always') return true;

  if (when === 'asked') return false;

  if ('secrets' in when) return ctx.config.secrets === when.secrets;

  return (
    ctx.installed.includes(when.dependency) ||
    rootDevDependencies(ctx.config).includes(when.dependency)
  );
};

// The skills sync writes for this repo, with the agents feature only.
export const enabledSkills = (ctx: GenContext) =>
  ctx.config.features.agents
    ? Array.filter(
        Record.keys(skillCatalog),
        (name) => ctx.config.skills?.[name] ?? isOnByDefault(ctx, name),
      )
    : [];

export const skillsGenerator: Generator = (ctx) => {
  const names = enabledSkills(ctx);

  return {
    files: Array.flatMap(names, (name) =>
      Array.flatMap(skillCatalog[name].roots, (root) =>
        Array.map(Record.toEntries(agentSkills[name] ?? {}), ([file, lines]) =>
          owned(`${root}/${name}/${file}`, Array.join(lines, '\n')),
        ),
      ),
    ),
    // Vendored text, like what Rulesync writes beside it: the repo's
    // formatter and linters leave both folders alone.
    ignore: Array.isReadonlyArrayNonEmpty(names) ? SKILL_PRUNE : [],
  };
};
