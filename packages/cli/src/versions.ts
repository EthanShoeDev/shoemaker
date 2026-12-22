import { Record, String } from 'effect';

import { cliVersion } from './engine/meta.ts';

// Every dependency version a generated repo can receive. Generators ask for a
// name through `GenContext.version`, which throws on a name missing here, so
// nothing is ever emitted as `latest`. Families move together: bump a family
// as one edit. `bun run update:generated-versions` moves every pin here to
// npm's latest.

const effect = '4.2.1';
const oxlint = '1.98.0';

// Alchemy releases every package at one version, and its packages pin the
// @distilled.cloud SDKs at one version of theirs. Exact pins: a beta moves
// APIs between releases.
const alchemy = '2.0.0-beta.88';
const distilled = '1.0.0-rc.23';
const tanstackRouter = '^1.171.0';
const expoSdk = '~58.1.4';

// Changesets releases the shoemaker packages as one fixed group, so the CLI's
// own version is theirs. On 0.x a caret only admits patches, so a literal here
// fell behind the first minor release.
const shoemaker = `^${cliVersion}`;

// The packages this repo publishes as one changesets `fixed` group.
export const shoemakerFamily = [
  'shoemaker',
  'shoemaker-oxlint-config',
  'shoemaker-oxlint-plugins',
  'shoemaker-oxfmt-config',
  'shoemaker-typescript-config',
  'shoemaker-knip-config',
  'shoemaker-alchemy',
  'shoemaker-wiki',
] as const;

// Every runtime package Effect-TS/effect-smol publishes in lockstep with
// `effect` (update-versions moves them only together). Dependencies such as
// alchemy pull these with caret ranges that drift past the exact effect pin,
// so the root package.json overrides every one of them to `effect`'s version.
export const effectFamily = [
  'effect',
  '@effect/ai-anthropic',
  '@effect/ai-cloudflare',
  '@effect/ai-openai',
  '@effect/ai-openai-compat',
  '@effect/ai-openrouter',
  '@effect/ai-typesafe',
  '@effect/atom-react',
  '@effect/atom-solid',
  '@effect/atom-vue',
  '@effect/opentelemetry',
  '@effect/platform-browser',
  '@effect/platform-bun',
  '@effect/platform-deno',
  '@effect/platform-node',
  '@effect/platform-node-shared',
  '@effect/sql-clickhouse',
  '@effect/sql-d1',
  '@effect/sql-libsql',
  '@effect/sql-mssql',
  '@effect/sql-mysql2',
  '@effect/sql-pg',
  '@effect/sql-pglite',
  '@effect/sql-sqlite-bun',
  '@effect/sql-sqlite-do',
  '@effect/sql-sqlite-node',
  '@effect/sql-sqlite-react-native',
  '@effect/sql-sqlite-wasm',
  '@effect/ui-devtools',
  '@effect/ui-native',
  '@effect/vitest',
] as const;

export const versions = {
  // shoemaker itself
  shoemaker,
  'shoemaker-oxlint-config': shoemaker,
  'shoemaker-oxlint-plugins': shoemaker,
  'shoemaker-oxfmt-config': shoemaker,
  'shoemaker-typescript-config': shoemaker,
  'shoemaker-knip-config': shoemaker,
  'shoemaker-alchemy': shoemaker,
  'shoemaker-wiki': shoemaker,

  // Effect family: exact pins, all on the same version
  // (effect-versions check enforces it in bun.lock).
  effect,
  '@effect/platform-bun': effect,
  '@effect/platform-node': effect,
  '@effect/platform-browser': effect,
  '@effect/vitest': effect,
  '@effect/opentelemetry': effect,
  '@effect/atom-react': effect,
  '@effect/sql-pg': effect,
  // @effect/tsgo 0.79.0 supports oxlint 1.97 and 1.98, tsgolint 7.1.2000, TS 7.1.2.
  '@effect/tsgo': '0.79.0',
  '@effect/language-service': '^0.87.5',

  // Lint / format family: oxlint, its plugin API and tsgolint move together.
  oxlint,
  '@oxlint/plugins': oxlint,
  'oxlint-tsgolint': '7.1.2000',
  oxfmt: '0.84.0',
  knip: '^6.57.0',
  jscpd: '^5.4.4',
  '@tanstack/eslint-plugin-query': '^5.108.9',
  'eslint-plugin-playwright': '^2.12.3',
  'eslint-plugin-testing-library': '^7.16.3',

  // Toolchain
  // Exact: installing fails on a TypeScript @effect/tsgo does not support (its
  // `prepare` patch refuses it), and a range lets a new repo resolve to one.
  typescript: '7.1.2',
  turbo: '^2.11.17',
  nx: '^24.1.1',
  tsdown: '^0.23.11',
  vitest: '^5.1.2',
  '@types/node': '^26.6.12',
  'bun-types': '^1.5.0',
  '@changesets/cli': '^3.2.0',
  '@changesets/changelog-github': '^2.0.1',

  // Spec-driven changes (openspec/)
  // Exact: generators/openspec/skills.gen.ts is this version's skills.
  '@fission-ai/openspec': '2.4.2',

  // Project MCP servers and skills for Claude Code, Antigravity CLI and Codex
  // (.rulesync/). Exact: a release can change what its adapters write, which
  // `agents:check` would report as drift.
  rulesync: '52.0.0',

  // Infra: every Alchemy package at one release.
  alchemy,
  '@alchemy.run/cloudflare': alchemy,
  '@alchemy.run/aws': alchemy,
  '@alchemy.run/github': alchemy,
  '@alchemy.run/frontend-frameworks': alchemy,
  '@alchemy.run/infisical': alchemy,
  '@alchemy.run/sql': alchemy,
  // The SDK @alchemy.run/infisical pins: shoemaker-alchemy's Infisical
  // resources import it.
  '@distilled.cloud/infisical': distilled,

  // React / web
  react: '^19.3.1',
  'react-dom': '^19.3.1',
  '@types/react': '^19.3.4',
  '@types/react-dom': '^19.3.0',
  vite: '^8.4.5',
  '@vitejs/plugin-react': '^6.3.1',
  '@rolldown/plugin-babel': '^0.3.2',
  'babel-plugin-react-compiler': '^1.0.0',
  // Babel 7 while the repo can hold an Expo app: bun's hoisted linker puts
  // the web app's @babel/core at the root, where Metro loads it and Expo's
  // Babel 7 presets refuse 8. @rolldown/plugin-babel takes either.
  '@babel/core': '^7.29.0',
  tailwindcss: '^4.3.5',
  '@tailwindcss/vite': '^4.3.5',
  // shoemaker-wiki styles its pages' prose with it.
  '@tailwindcss/typography': '^0.5.20',
  '@tanstack/react-start': '^1.170.1',
  '@tanstack/react-router': tanstackRouter,
  '@tanstack/router-plugin': '^1.170.1',
  '@tanstack/react-query': '^5.108.9',
  '@tanstack/react-router-ssr-query': '^1.167.3',
  // Pre-1.0: pin minor.
  'raf-effect-atom': '~0.3.3',

  // Effect UI ships in `effect` (effect/ui, effect/ui/kit); its devtools and
  // native renderer release with it.
  '@effect/ui-devtools': effect,
  '@effect/ui-native': effect,
  // @effect/ui-native's Node tests (NativeVitest) strip React Native's Flow
  // and JSX with these.
  'flow-remove-types': '^2.350.0',
  sucrase: '^3.35.1',

  // shoemaker-wiki highlights code blocks with it at build time. The root
  // catalog holds the same pin (CATALOG_FOLLOWS), which update-versions moves
  // with this one.
  shiki: '^4.7.0',
  // shoemaker-wiki renders Mermaid fences to SVG with it at build time.
  'beautiful-mermaid': '^1.1.3',

  // Expo family: let `expo install --fix` own the exact RN-side versions.
  expo: expoSdk,
  'expo-router': '~58.1.1',
  'expo-status-bar': '~58.0.6',
  'expo-system-ui': '~58.0.7',
  'expo-constants': '~58.0.16',
  'expo-linking': '~58.0.17',
  'expo-dev-client': '~58.0.23',
  'react-native-safe-area-context': '~5.11.1',
  'react-native-screens': '~4.31.0',
  'react-native': '0.88.2',
  uniwind: '^1.14.1',
} as const;

// Pins this repo's root catalog holds too: update-versions moves the catalog's
// with the one here, so the packages build against what generated repos get.
export const CATALOG_FOLLOWS: ReadonlyArray<Dependency> = [
  'shiki',
  'beautiful-mermaid',
  'tailwindcss',
  '@tailwindcss/vite',
  '@tailwindcss/typography',
];

// A pin update-versions can move: exact, `^` or `~`, with an optional
// prerelease. Anything else stays where it is.
export const NPM_SPEC = /^([~^]?)(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/u;

export type Dependency = keyof typeof versions;

const pinned: Readonly<Record<string, string>> = versions;

export const isDependency = (name: string): name is Dependency =>
  Record.has(pinned, name);

// alchemy and its @alchemy.run packages, with the @distilled.cloud SDKs they
// pin: each family releases at one version.
export const isAlchemyPackage = (name: string) =>
  name === 'alchemy' ||
  String.startsWith('@alchemy.run/')(name) ||
  String.startsWith('@distilled.cloud/')(name);

const effectPackages: ReadonlySet<string> = new Set(effectFamily);

const isEffectPackage = (name: string) => effectPackages.has(name);

// Packages released in lockstep with others, which the root catalog and
// overrides hold to one version even when the repo added them itself.
export const isFamilyPackage = (name: string) =>
  isEffectPackage(name) || isAlchemyPackage(name);

export const versionOf = (name: string): string => {
  // A family package a repo added itself (its own `@alchemy.run/sql` or
  // `@effect/sql-d1`) is held to the same release as those pinned here.
  if (!isDependency(name) && isEffectPackage(name)) return effect;

  if (!isDependency(name) && isAlchemyPackage(name))
    return String.startsWith('@distilled.cloud/')(name) ? distilled : alchemy;

  if (!isDependency(name)) {
    throw new Error(
      `No pinned version for "${name}". Add it to packages/cli/src/versions.ts.`,
    );
  }

  return versions[name];
};

// The nixpkgs revision a new repo's flake.lock starts on, so its first
// `nix fmt` or `nix develop` doesn't write one (an uncommitted file right
// after init). `bun run update:nix-flake` moves a repo past it.
export const nixpkgsLock = {
  rev: '1e69be93f90631933f1b6cb823bc985c152d2575',
  narHash: 'sha256-HMxPvn+E8xe2pPmMSAfY5wTMsLiTMo8adcwFCTZ0T9A=',
  lastModified: 1797493581,
} as const;

// The Android toolchain nix/android.nix composes for Expo apps, matching what
// the Expo SDK's React Native builds with
// (react-native/gradle/libs.versions.toml: compileSdk, buildTools,
// ndkVersion). Bump it with `expo`.
export const androidToolchain = {
  // android-nixpkgs attribute; installs platforms/android-37.0.
  platform: 'platforms-android-37-0',
  buildTools: '37.0.0',
  // AGP's default, for library modules that set no buildToolsVersion
  // (react-native-gesture-handler). Bump it with AGP.
  agpBuildTools: '36.0.0',
  ndk: '27.1.12297006',
  cmake: '3.22.1',
} as const;

// android-nixpkgs (and its own inputs) as `nix flake lock` pins them next to
// nixpkgsLock, so a new repo with an Expo app is locked before any nix
// command runs.
export const androidLockNodes = {
  'android-nixpkgs': {
    inputs: {
      devshell: 'devshell',
      'flake-utils': 'flake-utils',
      nixpkgs: ['nixpkgs'],
    },
    locked: {
      lastModified: 1797904849,
      narHash: 'sha256-oUManmCBwSCMEEZEa3WmXQt3VCn33HkEr05hu9txH/M=',
      owner: 'tadfisher',
      repo: 'android-nixpkgs',
      rev: '08aaf91c2043e4a2a47716a34477e1d66f5fcf0b',
      type: 'github',
    },
    original: {
      owner: 'tadfisher',
      repo: 'android-nixpkgs',
      type: 'github',
    },
  },
  devshell: {
    inputs: {
      nixpkgs: ['android-nixpkgs', 'nixpkgs'],
    },
    locked: {
      lastModified: 1791918082,
      narHash: 'sha256-oN9JrhRfHa7MUTdUq+11dHn7u0Z4WfEA4mhzBq0/zoQ=',
      owner: 'numtide',
      repo: 'devshell',
      rev: '9e29c63dde99a2d80c94b3d024c9768c01544558',
      type: 'github',
    },
    original: {
      owner: 'numtide',
      repo: 'devshell',
      type: 'github',
    },
  },
  'flake-utils': {
    inputs: {
      systems: 'systems',
    },
    locked: {
      lastModified: 1794427683,
      narHash: 'sha256-o7ey9gEilsxaifqJWnBDlYSKbNWYQYtKwDyXeZU2kaU=',
      owner: 'numtide',
      repo: 'flake-utils',
      rev: 'cd489559845d81f673a12885576016c65cbe9363',
      type: 'github',
    },
    original: {
      owner: 'numtide',
      repo: 'flake-utils',
      type: 'github',
    },
  },
  systems: {
    locked: {
      lastModified: 1791244623,
      narHash: 'sha256-uuanbkFk8a313Zfrxdcz8Us/yQtaxNnKJtX8v0ZPpd8=',
      owner: 'nix-systems',
      repo: 'default',
      rev: 'd36eeed142f88b5a636f2e3856a53c61654cf29b',
      type: 'github',
    },
    original: {
      owner: 'nix-systems',
      repo: 'default',
      type: 'github',
    },
  },
} as const;
