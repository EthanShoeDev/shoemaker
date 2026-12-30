import { assert, describe, it } from '@effect/vitest';
import { Array, Effect } from 'effect';

import { renderConfigFile } from '../../src/config/render.ts';
import { alchemySecrets } from '../../src/doctor/alchemy-secrets.ts';
import { preset, render } from '../generators/root/fixtures.ts';
import { failures, runCheck } from './helpers.ts';

// What shoemaker generates for the web preset (alchemy, infisical, infra.ci,
// infisicalProject set): the check's passing case.
const generated = Effect.gen(function* () {
  const config = preset('web');
  const { text } = render(config);

  return {
    'shoemaker.config.ts': yield* renderConfigFile(config),
    'alchemy.run.ts': text('alchemy.run.ts'),
    'infra/infisical.ts': text('infra/infisical.ts'),
    'infra/github.run.ts': text('infra/github.run.ts'),
  };
});

describe('alchemy-secrets doctor check', () => {
  it.effect('passes what shoemaker generates', () =>
    Effect.gen(function* () {
      const files = yield* generated;
      const findings = yield* runCheck(alchemySecrets, files);
      assert.deepStrictEqual(
        Array.map(findings, (f) => f.ok),
        [true],
      );
    }),
  );

  it.effect('flags an unset infra.infisicalProject', () =>
    Effect.gen(function* () {
      const found = yield* failures(alchemySecrets, {
        ...(yield* generated),
        'infra/infisical.ts':
          'export const INFISICAL_PROJECT: string | undefined = undefined;\n',
      });

      assert.deepStrictEqual(
        Array.map(found, (f) => f.path),
        ['shoemaker.config.ts'],
      );
    }),
  );

  it.effect(
    'flags a Stack and a credentials stack from an older shoemaker',
    () =>
      Effect.gen(function* () {
        const found = yield* failures(alchemySecrets, {
          ...(yield* generated),
          'alchemy.run.ts':
            "export default Alchemy.Stack('sample', { providers, state }, program);\n",
          'infra/github.run.ts':
            "const names = ['INFISICAL_CLIENT_ID', 'INFISICAL_CLIENT_SECRET'];\n",
        });

        assert.deepStrictEqual(
          Array.map(found, (f) => f.path),
          ['alchemy.run.ts', 'infra/github.run.ts'],
        );
      }),
  );

  it.effect(
    'says nothing about a repo without alchemy or secrets: infisical',
    () =>
      Effect.gen(function* () {
        const noAlchemy = yield* runCheck(alchemySecrets, {
          'shoemaker.config.ts': "export default { secrets: 'infisical' };\n",
        });

        const noInfisical = yield* runCheck(alchemySecrets, {
          'shoemaker.config.ts': "export default { secrets: 'none' };\n",
          'alchemy.run.ts': 'export default stack;\n',
        });

        assert.deepStrictEqual(noAlchemy, []);
        assert.deepStrictEqual(noInfisical, []);
      }),
  );
});
