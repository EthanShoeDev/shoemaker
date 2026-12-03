import { Array as Arr, String as Str } from 'effect';

import type { ShoemakerConfig } from '../../src/config/schema.ts';

// Repos with only a Foldkit app or only an Expo app, which adding the Effect
// UI kinds must not change. `unchanged.json` holds what shoemaker generated
// for them before those kinds existed.

type Defaults = (name: string) => ShoemakerConfig;

export const foldkitOnly = (defaults: Defaults): ShoemakerConfig => {
  const base = defaults('sample-foldkit');
  // Without agentToolingSync, as configs were before it existed.
  const { agentToolingSync: _sync, ...features } = base.features;
  return {
    ...base,
    features,
    apps: [
      { name: 'site', kind: 'foldkit', domain: 'sample.dev' },
      { name: 'blog', kind: 'foldkit', rendering: 'spa' },
    ],
    infra: { kind: 'alchemy', deploy: 'cloudflare', state: 'local' },
  };
};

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
  foldkit: (path: string) =>
    Arr.some(['apps/site/', 'apps/blog/'], (dir) =>
      Str.startsWith(dir)(path),
    ) ||
    path === 'knip.ts' ||
    path === 'oxlint.config.ts' ||
    path === 'alchemy.run.ts',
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
