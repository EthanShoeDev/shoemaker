import { String as Str } from 'effect';

import type { ShoemakerConfig } from '../../src/config/schema.ts';

// A repo with only an Expo app, which adding the Effect UI kinds must not
// change. `unchanged.json` holds what shoemaker generated for it before those
// kinds existed.

type Defaults = (name: string) => ShoemakerConfig;

export const expoOnly = (defaults: Defaults): ShoemakerConfig => ({
  ...defaults('sample-expo'),
  apps: [
    {
      name: 'mobile',
      kind: 'expo',
      androidRelease: { package: 'dev.sample.mobile' },
    },
  ],
  features: { changesets: true, agents: true, vscode: true },
});

// The app's own files, and for Expo the repo files its kind turns on. Files
// that carry dependency versions are left out: they move every week.
export const fixtureScope = {
  expo: (path: string) =>
    Str.startsWith('apps/mobile/')(path) ||
    [
      'bunfig.toml',
      'nix/android.nix',
      '.vscode/extensions.json',
      'turbo.jsonc',
      'knip.ts',
      'oxlint.config.ts',
      '.github/workflows/release.yml',
    ].includes(path),
};
