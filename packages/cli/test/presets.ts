import { defaultConfig, type ShoemakerConfig } from '../src/config/schema.ts';

// Sample configs e2e.test.ts generates, installs and checks. Together they
// cover every wizard option at least once.
export const presets: Readonly<Record<string, ShoemakerConfig>> = {
  minimal: {
    ...defaultConfig('sample-minimal'),
    packages: [{ name: 'core', kind: 'library' }],
    secrets: 'none',
    // A Stack with only the GitHub provider: resources added by hand, state
    // in .alchemy/.
    infra: {
      kind: 'alchemy',
      deploy: 'none',
      state: 'local',
      providers: ['github'],
    },
    ci: 'none',
  },
  web: {
    ...defaultConfig('sample-web'),
    apps: [
      { name: 'web', kind: 'tanstack-start', api: 'api' },
      { name: 'api', kind: 'effect-api' },
      { name: 'edge', kind: 'effect-api', runtime: 'worker' },
    ],
    packages: [
      { name: 'core', kind: 'library' },
      { name: 'frontend', kind: 'frontend', api: 'api' },
    ],
    secrets: 'varlock',
    infra: {
      kind: 'alchemy',
      deploy: 'cloudflare',
      state: 'cloudflare',
      providers: ['cloudflare', 'github'],
      // stacks/github.ts, the deploy workflow and pr-<n> previews.
      ci: { repository: 'EthanShoeDev/sample-web' },
    },
  },
  full: {
    ...defaultConfig('sample-full'),
    apps: [
      { name: 'web', kind: 'tanstack-start' },
      { name: 'site', kind: 'foldkit', domain: 'sample.dev' },
      {
        name: 'mobile',
        kind: 'expo',
        androidRelease: { package: 'dev.sample.mobile' },
      },
      { name: 'api', kind: 'effect-api' },
      { name: 'cli', kind: 'effect-cli' },
    ],
    packages: [{ name: 'core', kind: 'library' }],
    taskRunner: 'nx',
    secrets: 'secretspec',
    infra: {
      kind: 'alchemy',
      deploy: 'aws',
      state: 'aws',
      ci: { repository: 'EthanShoeDev/sample-full', previews: false },
    },
    features: { changesets: true, agents: true, vscode: true },
  },
};
