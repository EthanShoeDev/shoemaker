import { assert, describe, it } from '@effect/vitest';
import { Array as Arr } from 'effect';

import {
  APP_DESCRIPTIONS,
  APP_KINDS,
  nameApps,
} from '../../src/commands/init.ts';

describe('the wizard app kinds', () => {
  it('offer Effect UI before Foldkit, which is legacy', () => {
    assert.deepStrictEqual(APP_KINDS, [
      'tanstack-start',
      'effect-ui',
      'foldkit',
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
        'Foldkit site (legacy)',
        'Expo mobile app (React)',
        'Effect UI mobile app',
        'Effect HTTP API',
        'Effect CLI',
      ],
    );
  });

  it('name Effect UI apps as Foldkit and Expo ones, suffixing clashes', () => {
    assert.deepStrictEqual(
      nameApps([
        { kind: 'effect-ui' },
        { kind: 'foldkit' },
        { kind: 'effect-ui-native' },
        { kind: 'expo' },
      ]),
      [
        { kind: 'effect-ui', name: 'site' },
        { kind: 'foldkit', name: 'site-2' },
        { kind: 'effect-ui-native', name: 'mobile' },
        { kind: 'expo', name: 'mobile-2' },
      ],
    );
  });
});
