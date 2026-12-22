import { assert, describe, it } from '@effect/vitest';

import { shareLongNotes } from '../../../scripts/lib/changelogs.ts';

const LONG = `- [\`05d7e2a\`](https://x.test/c) Thanks [@E](https://x.test/E)! - A project
  wiki, in \`wiki/\`. It has steps:

  1. Add the \`wiki\` key to \`shoemaker.config.ts\` and run sync.
  2. Move each page of the old docs site into \`wiki/\`, at the same path, and
     give it a title and a description.`;

const log = (name: string, dir: string, items: string) => ({
  name,
  file: `packages/${dir}/CHANGELOG.md`,
  text: `# ${name}\n\n## 0.2.0\n\n### Patch Changes\n\n${items}\n\n## 0.1.0\n\n### Patch Changes\n\n${LONG}\n`,
});

describe('shareLongNotes', () => {
  it('keeps shared notes in the primary changelog and links to them, leaving published sections and own notes', () => {
    const cli = log('shoemaker', 'cli', LONG);
    const own = '- Only the board changed.';
    const board = log('shoemaker-board', 'board', `${LONG}\n${own}`);

    const [first, second] = shareLongNotes([board, cli], {
      primary: 'shoemaker',
      repo: 'E/r',
    });

    assert.deepStrictEqual(first, cli);
    assert.deepStrictEqual(
      second,
      log(
        'shoemaker-board',
        'board',
        `- [\`05d7e2a\`](https://x.test/c) Thanks [@E](https://x.test/E)! - A project wiki, in \`wiki/\`.
  Full notes: [shoemaker@0.2.0](https://github.com/E/r/blob/main/packages/cli/CHANGELOG.md#020).
${own}`,
      ),
    );
  });
});
