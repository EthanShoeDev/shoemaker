import { assert, describe, it } from '@effect/vitest';
import { Array as Arr } from 'effect';

import {
  APP_DESCRIPTIONS,
  APP_KINDS,
  nameApps,
} from '../../src/commands/init.ts';

describe('the wizard app kinds', () => {
  it('offer every kind, Effect UI as the web app after TanStack Start', () => {
    assert.deepStrictEqual(APP_KINDS, [
      'tanstack-start',
      'effect-ui',
      'expo',
      'effect-ui-native',
      'effect-api',
      'effect-cli',
    ]);
    assert.deepStrictEqual(
      Arr.map(APP_KINDS, (kind) => APP_DESCRIPTIONS[kind]),
      [
        'TanStack Start web app',
        'Effect UI web app',
        'Expo mobile app (React)',
        'Effect UI mobile app',
        'Effect HTTP API',
        'Effect CLI',
      ],
    );
  });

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
