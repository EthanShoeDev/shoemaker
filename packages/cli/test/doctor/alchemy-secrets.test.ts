import { assert, describe, it } from '@effect/vitest';
import { Array as Arr, Effect } from 'effect';

import { alchemySecrets } from '../../src/doctor/alchemy-secrets.ts';
import { preset, render } from '../generators/root/fixtures.ts';
import { failures, runCheck } from './helpers.ts';

// What shoemaker generates for the web preset (alchemy, varlock, infra.ci,
// infisicalProject set): the check's passing case.
const generated = () => {
  const { text } = render(preset('web'));
  return {
    'alchemy.run.ts': text('alchemy.run.ts'),
    'stacks/infisical.ts': text('stacks/infisical.ts'),
    'stacks/github.ts': text('stacks/github.ts'),
    '.env.schema': text('.env.schema'),
  };
};

describe('alchemy-secrets doctor check', () => {
  it.effect('passes what shoemaker generates', () =>
    Effect.gen(function* () {
      const findings = yield* runCheck(alchemySecrets, generated());
      assert.deepStrictEqual(
        Arr.map(findings, (f) => f.ok),
        [true],
      );
    }),
  );

  it.effect('flags an unset infra.infisicalProject', () =>
    Effect.gen(function* () {
      const found = yield* failures(alchemySecrets, {
        ...generated(),
        'stacks/infisical.ts':
          'export const INFISICAL_PROJECT: string | undefined = undefined;\n',
      });
      assert.deepStrictEqual(
        Arr.map(found, (f) => f.path),
        ['shoemaker.config.ts'],
      );
    }),
  );

  it.effect(
    'flags a Stack and a credentials stack from an older shoemaker',
    () =>
      Effect.gen(function* () {
        const found = yield* failures(alchemySecrets, {
          ...generated(),
          'alchemy.run.ts':
            "export default Alchemy.Stack('sample', { providers, state }, program);\n",
          'stacks/github.ts':
            "const names = ['INFISICAL_CLIENT_ID', 'INFISICAL_CLIENT_SECRET'];\n",
        });
        assert.deepStrictEqual(
          Arr.map(found, (f) => f.path),
          ['alchemy.run.ts', 'stacks/github.ts'],
        );
      }),
  );

  it.effect(
    'says nothing about a repo without alchemy or a secrets manager',
    () =>
      Effect.gen(function* () {
        const noAlchemy = yield* runCheck(alchemySecrets, {
          '.env.schema': '# schema\n',
        });
        const noManager = yield* runCheck(alchemySecrets, {
          'alchemy.run.ts': 'export default stack;\n',
        });
        assert.deepStrictEqual(noAlchemy, []);
        assert.deepStrictEqual(noManager, []);
      }),
  );
});
