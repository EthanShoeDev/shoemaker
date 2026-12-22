import { assert, describe, it } from '@effect/vitest';

import { nameApps } from '../../src/commands/init.ts';

describe('the wizard app kinds', () => {
  it('name apps by kind, suffixing clashes', () => {
    assert.deepStrictEqual(
      nameApps([
        { kind: 'effect-ui' },
        { kind: 'effect-ui' },
        { kind: 'effect-ui-native' },
        { kind: 'expo' },
      ]),
      [
        { kind: 'effect-ui', name: 'site' },
        { kind: 'effect-ui', name: 'site-2' },
        { kind: 'effect-ui-native', name: 'mobile' },
        { kind: 'expo', name: 'mobile-2' },
      ],
    );
  });
});
