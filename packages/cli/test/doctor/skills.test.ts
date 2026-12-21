import { assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import { skillCopyFindings } from '../../src/doctor/skills.ts';
import { lockEntry, makePlan } from '../../src/engine/plan.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';
import { GeneratedFile } from '../../src/engine/types.ts';

const skill = GeneratedFile.Text({
  path: '.claude/skills/effect/CONFIG.md',
  content: 'vendored\n',
  strategy: 'owned',
});

const planWith = Effect.fnUntraced(function* (disk: string) {
  const entry = yield* lockEntry(skill, 'vendored\n');

  return yield* makePlan(makeMemoryRepo({ [skill.path]: disk }), [skill], {
    cliVersion: '0.0.0',
    files: { [skill.path]: entry },
  });
});

describe('skill copies', () => {
  it.effect('pass as sync wrote them', () =>
    Effect.gen(function* () {
      const plan = yield* planWith('vendored\n');
      const findings = skillCopyFindings(plan);
      assert.deepStrictEqual(findings, [
        { ok: true, message: 'every skill sync writes is as it wrote it' },
      ]);
    }),
  );

  it.effect('fail when edited, naming the path', () =>
    Effect.gen(function* () {
      const plan = yield* planWith('edited\n');
      const [finding] = skillCopyFindings(plan);
      assert.isFalse(finding?.ok);
      assert.strictEqual(finding?.path, skill.path);
      assert.include(finding?.fix, 'Project notes');
    }),
  );
});
