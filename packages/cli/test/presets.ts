import { defaultConfig, type ShoemakerConfig } from '../src/config/schema.ts';

// Sample configs e2e.test.ts generates, installs and checks. Together they
// cover every wizard option at least once.
export const presets = {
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
    // Pages checked in lint:check and built by wiki:build; nothing deployed.
    wiki: { hosting: 'local' },
  },
  // A repo that deploys nothing and only loads its secrets from Infisical,
  // over local state: a game client or a tool repo. It is also the adopted
  // repo: tests on Bun's runner, its own stages instead of the infra:*
  // scripts, and paths of its own kept out of the linters.
  'secrets-only': {
    ...defaultConfig('sample-secrets-only'),
    packages: [{ name: 'core', kind: 'library' }],
    testRunner: 'bun',
    secrets: 'infisical',
    infra: {
      kind: 'alchemy',
      deploy: 'none',
      state: 'local',
      infisicalProject: 'sample-secrets-only',
      profile: 'personal',
      scripts: false,
      agentsMayRun: true,
    },
    ci: 'none',
    ignore: ['docs/**'],
  },
  // A repo that deploys elsewhere and keeps Alchemy state in a Postgres
  // database it runs, reading its secrets (and the state URL) from Infisical.
  postgres: {
    ...defaultConfig('sample-postgres'),
    packages: [{ name: 'core', kind: 'library' }],
    secrets: 'infisical',
    infra: {
      kind: 'alchemy',
      deploy: 'none',
      state: 'postgres',
      infisicalProject: 'sample-postgres',
      profile: 'personal',
    },
    ci: 'none',
  },
  // A private wiki deployed with the stack beside the board, which the repo
  // depends on before its first sync (e2e.test.ts), so the seed stack
  // declares both and the wiki links thread references into the board.
  wiki: {
    ...defaultConfig('sample-wiki'),
    packages: [{ name: 'core', kind: 'library' }],
    secrets: 'infisical',
    infra: {
      kind: 'alchemy',
      deploy: 'cloudflare',
      state: 'cloudflare',
      infisicalProject: 'sample-wiki',
      profile: 'personal',
    },
    wiki: { hosting: 'cloudflare', domain: 'wiki.sample.dev' },
  },
  web: {
    ...defaultConfig('sample-web'),
    apps: [
      { name: 'web', kind: 'tanstack-start', api: 'api' },
      { name: 'api', kind: 'effect-api' },
      { name: 'edge', kind: 'effect-api', runtime: 'worker' },
      // Server-rendered, with a domain: the Worker over the build's handler.
      { name: 'site', kind: 'effect-ui', domain: 'sample.dev' },
    ],
    packages: [
      { name: 'core', kind: 'library' },
      { name: 'frontend', kind: 'frontend', api: 'api' },
    ],
    secrets: 'infisical',
    infra: {
      kind: 'alchemy',
      deploy: 'cloudflare',
      state: 'cloudflare',
      providers: ['cloudflare', 'github'],
      // The full preset leaves it unset, so both forms of infra/infisical.ts
      // are typechecked.
      infisicalProject: '00000000-0000-4000-8000-000000000000',
      // infra/github.run.ts, the deploy workflow and pr-<n> previews.
      ci: { repository: 'EthanShoeDev/sample-web' },
      // minimal and full leave it unset, so both forms of infra/profile.ts
      // are typechecked.
      profile: 'personal',
    },
  },
  full: {
    ...defaultConfig('sample-full'),
    apps: [
      // Served with no frontend package: the app's own src/api.runtime.ts.
      { name: 'web', kind: 'tanstack-start', api: 'api' },
      { name: 'site', kind: 'effect-ui', domain: 'sample.dev' },
      {
        name: 'mobile',
        kind: 'expo',
        androidRelease: { package: 'dev.sample.mobile' },
      },
      { name: 'api', kind: 'effect-api' },
      { name: 'cli', kind: 'effect-cli' },
      { name: 'app', kind: 'effect-ui', rendering: 'spa' },
      {
        name: 'native',
        kind: 'effect-ui-native',
        androidRelease: { package: 'dev.sample.native' },
      },
    ],
    packages: [{ name: 'core', kind: 'library' }],
    taskRunner: 'nx',
    secrets: 'infisical',
    infra: {
      kind: 'alchemy',
      deploy: 'aws',
      state: 'aws',
      ci: { repository: 'EthanShoeDev/sample-full', previews: false },
    },
    // No agentToolingSync, as in a config from before the option: the
    // .mcp.json shoemaker merges into.
    features: { changesets: true, agents: true, vscode: true },
  },
} satisfies Readonly<Record<string, ShoemakerConfig>>;
