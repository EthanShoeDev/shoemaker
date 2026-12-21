import { assert, describe, it } from '@effect/vitest';
import { Array, Effect } from 'effect';

import { infraFolder } from '../../src/doctor/infra-folder.ts';
import { failures, runCheck } from './helpers.ts';

describe('infra-folder doctor check', () => {
  it.effect('passes stack files in infra/', () =>
    Effect.gen(function* () {
      const found = yield* failures(infraFolder, {
        'alchemy.run.ts':
          "import { stageSecrets } from './infra/infisical.ts';\n",
        'infra/github.run.ts': '// credentials stack\n',
      });

      assert.lengthOf(found, 0);
    }),
  );

  it.effect('fails while a stacks/ folder remains, with the steps', () =>
    Effect.gen(function* () {
      const found = yield* failures(infraFolder, {
        'alchemy.run.ts':
          "import { stageSecrets } from './stacks/infisical.ts';\n",
        'infra/infisical.ts': '// rewritten by sync\n',
        'stacks/github.ts': '// seed, not moved yet\n',
        'stacks/infisical.ts': '// orphan\n',
      });

      assert.lengthOf(found, 1);
      assert.include(found[0]?.message ?? '', 'stacks/github.ts');
      assert.include(
        found[0]?.fix ?? '',
        'git mv stacks/github.ts infra/github.run.ts',
      );
      assert.isTrue(Array.every(found, (f) => f.path === 'stacks/'));
    }),
  );

  it.effect('fails a stack in infra/ not named *.run.ts, with the rename', () =>
    Effect.gen(function* () {
      const found = yield* failures(infraFolder, {
        'alchemy.run.ts': 'export default Alchemy.Stack();\n',
        'infra/github.ts':
          "import * as Alchemy from 'alchemy';\n\nexport default Alchemy.Stack('x-github', {}, program);\n",
        'infra/dns/zones.ts': "export default Stack('zones', {}, program);\n",
        'infra/mail.run.ts': "export default Alchemy.Stack('mail', {}, x);\n",
        'infra/stack.ts': 'export const program = Effect.void;\n',
      });

      assert.deepStrictEqual(
        Array.map(found, (f) => f.path),
        ['infra/dns/zones.ts', 'infra/github.ts'],
      );
      assert.include(
        found[0]?.fix ?? '',
        'git mv infra/dns/zones.ts infra/dns/zones.run.ts',
      );
    }),
  );

  it.effect('ignores a stacks/ folder in a repo without Alchemy', () =>
    Effect.gen(function* () {
      const findings = yield* runCheck(infraFolder, {
        'stacks/cdk.ts': '// some other tool\n',
      });

      assert.lengthOf(findings, 0);
    }),
  );
});
