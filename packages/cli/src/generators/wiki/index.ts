import { Array, String } from 'effect';

import { hasWiki, type ShoemakerConfig } from '../../config/schema.ts';
import type { Generator } from '../../engine/types.ts';
import { jsonMerge, seed } from '../shared.ts';

export const WIKI_PACKAGE = 'shoemaker-wiki';

// What a repo with a wiki installs at its root: the `wiki` bin and its peer.
export const wikiDevDependencies = (config: ShoemakerConfig) =>
  hasWiki(config) ? [WIKI_PACKAGE, '@effect/platform-bun'] : [];

// Frontmatter is one `key: value` line per field.
const descriptionOf = (config: ShoemakerConfig) =>
  config.description === ''
    ? `What ${config.name} is, and where to start reading.`
    : String.trim(String.replaceAll(/\s+/gu, ' ')(config.description));

const lines = (...text: ReadonlyArray<string>) => `${Array.join(text, '\n')}\n`;

const indexPage = (config: ShoemakerConfig) =>
  lines(
    '---',
    `title: ${config.name}`,
    `description: ${descriptionOf(config)}`,
    '---',
    '',
    `# ${config.name}`,
    '',
    'What the project is for, who uses it and what it deliberately leaves out.',
    'Keep this page short: it is the first page every reader opens.',
    '',
    '## Where to read next',
    '',
    ':::Cards',
    '::LinkCard{title="Status" href="/status/" description="Where the work stands."}',
    '::LinkCard{title="Map" href="/map/" description="Where things live in the repository."}',
    '::LinkCard{title="Lessons" href="/lessons/" description="Mistakes worth not repeating, and the rule each one added."}',
    ':::',
  );

const STATUS = lines(
  '---',
  'title: Status',
  'description: Where the work stands, one milestone per line with its state and date.',
  'order: 1',
  '---',
  '',
  '# Status',
  '',
  'One line per milestone, each with a status marker. Change the marker when',
  'the state changes, and move finished milestones to the end.',
  '',
  '```md',
  '- Sign-in with passkeys :Status[building]{date="2026-01-15"}',
  '```',
  '',
  ':::Aside{type="tip"}',
  '`wiki status` lists every marker by state and age.',
  ':::',
);

const MAP = lines(
  '---',
  'title: Map',
  'description: Where things live in the repository, and which folder to open for a given change.',
  'order: 2',
  '---',
  '',
  '# Map',
  '',
  'One section per area of the repository: what it holds and where to start',
  'reading. Link files instead of copying them. A file tree shows a folder at',
  'a glance:',
  '',
  '````md',
  ':::FileTree',
  '- apps/',
  '  - **web/** the site readers use',
  '- packages/',
  '  - …',
  ':::',
  '````',
  '',
  'Give this page `sources` that name the files it describes, then run',
  '`wiki verify wiki/map.md`; `wiki check` then flags the page when those files',
  'change.',
);

const LESSONS = lines(
  '---',
  'title: Lessons',
  'description: Mistakes made while building the project, how each was caught, and the rule it added.',
  'order: 3',
  '---',
  '',
  '# Lessons',
  '',
  'One entry per mistake worth not repeating: what went wrong, how it was',
  'caught and the fix. Each entry ends with the rule it added: an AGENTS.md',
  'line, a lint rule or a check.',
  '',
  '```md',
  '## Migrations ran against the wrong database',
  '',
  'A script read the production URL from a stale shell variable. Caught in',
  'review. The fix reads it from the secrets manager.',
  '',
  'Rule: `db:migrate` refuses a URL that is not the current stage’s.',
  '```',
);

// What `wiki catalog` writes for the seed pages, so `wiki:check` passes
// before anyone edits them.
const catalog = (config: ShoemakerConfig) =>
  lines(
    `# ${config.name}`,
    '',
    `> ${descriptionOf(config)}`,
    '',
    `- [${config.name}](/): ${descriptionOf(config)}`,
    '',
    '- [Status](/status/): Where the work stands, one milestone per line with its state and date.',
    '- [Map](/map/): Where things live in the repository, and which folder to open for a given change.',
    '- [Lessons](/lessons/): Mistakes made while building the project, how each was caught, and the rule it added.',
  );

export const wikiGenerator: Generator = (ctx) =>
  hasWiki(ctx.config)
    ? {
        files: [
          // Seeds: the pages are the repo's from the first sync on.
          seed('wiki/index.md', indexPage(ctx.config)),
          seed('wiki/status.md', STATUS),
          seed('wiki/map.md', MAP),
          seed('wiki/lessons.md', LESSONS),
          seed('wiki/llms.txt', catalog(ctx.config)),
          jsonMerge('package.json', {
            scripts: {
              'wiki:dev': 'wiki dev',
              'wiki:build': 'wiki build',
              'wiki:check': 'wiki check',
              'wiki:catalog': 'wiki catalog',
            },
          }),
        ],
        tasks: [
          {
            name: 'wiki:check',
            root: true,
            cache: false,
            comment:
              'Reads the pages, the files their `sources` name and git history, so\nit is never cached.',
          },
          { name: 'wiki:catalog', root: true, cache: false },
        ],
      }
    : {};
