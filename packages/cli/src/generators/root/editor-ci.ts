import { Array } from 'effect';

import { hasWiki, type ShoemakerConfig } from '../../config/schema.ts';
import type { Generator } from '../../engine/types.ts';
import { githubRepository } from '../infra/target.ts';
import {
  hasApp,
  hasExpoProject,
  owned,
  ownedJsonc,
  seed,
  seedJson,
} from '../shared.ts';
import { tailwindStylesheet } from './tooling.ts';

const vscodeSettings = (config: ShoemakerConfig) => {
  const settings = {
    'editor.formatOnSave': true,
    'editor.defaultFormatter': 'oxc.oxc-vscode',
    'editor.codeActionsOnSave': { 'source.fixAll.oxc': 'explicit' },
    'oxc.typeAware': true,
    'oxc.path.oxfmt': 'node_modules/oxfmt/bin/oxfmt',
    '[jsonc]': { 'editor.defaultFormatter': 'oxc.oxc-vscode' },
    '[typescript]': { 'editor.defaultFormatter': 'oxc.oxc-vscode' },
    '[typescriptreact]': { 'editor.defaultFormatter': 'oxc.oxc-vscode' },
    'direnv.restart.automatic': false,
    'js/ts.experimental.useTsgo': true,
    'js/ts.tsdk.path': 'node_modules/typescript/lib',
    'files.watcherExclude': {
      '**/.git/objects/**': true,
      '**/node_modules/**': true,
      '**/.turbo/**': true,
      '**/.nx/**': true,
      '**/.direnv/**': true,
      '**/dist/**': true,
      '**/.output/**': true,
      '**/coverage/**': true,
      '**/result': true,
      '**/.external/**': true,
    },
  };

  return hasApp(config, 'tanstack-start')
    ? {
        ...settings,
        'tailwindCSS.classAttributes': ['class', 'className'],
        'tailwindCSS.classFunctions': ['cn', 'clsx', 'cva'],
      }
    : settings;
};

const extensions = (config: ShoemakerConfig) => [
  'oxc.oxc-vscode',
  'mkhl.direnv',
  'jnoortheen.nix-ide',
  'effectful-tech.effect-vscode',
  ...(config.testRunner === 'bun' ? [] : ['vitest.explorer']),
  'oven.bun-vscode',
  ...(tailwindStylesheet(config) === undefined
    ? []
    : ['bradlc.vscode-tailwindcss']),
  ...(hasApp(config, 'tanstack-start') ? ['ms-playwright.playwright'] : []),
  ...(hasExpoProject(config) ? ['expo.vscode-expo-tools'] : []),
  ...(config.taskRunner === 'nx'
    ? ['nrwl.angular-console']
    : ['vercel.turbo-vsc']),
];

export const vscode: Generator = (ctx) =>
  ctx.config.features.vscode
    ? {
        files: [
          ownedJsonc('.vscode/settings.json', vscodeSettings(ctx.config)),
          ownedJsonc('.vscode/extensions.json', {
            recommendations: extensions(ctx.config),
          }),
        ],
      }
    : {};

// CI runs in the flake's default dev shell, so it gets what a local
// \`nix develop\` does: the pinned bun and node, \`nixPackages\`, and the
// shellHook's environment. nix-develop exports that shell to every later step
// of the job, \`uses:\` steps included.
const SETUP_ACTION = `name: Setup
description: Enter the flake's dev shell, cached, and install the frozen lockfile.
runs:
  using: composite
  steps:
    # Single-user Nix, which cache-nix-action can restore a store into. Flakes
    # and the flake's nixConfig (android-nixpkgs' cache) are on by default.
    - uses: nixbuild/nix-quick-install-action@v35
    # The whole store, so a run downloads nothing the last one on the default
    # branch had. One cache per job and nix-file hash: a new key starts from
    # empty rather than growing on top of the old store. Pull requests read the
    # default branch's cache and save none of their own.
    - uses: nix-community/cache-nix-action@v7
      with:
        primary-key: nix-\${{ runner.os }}-\${{ github.job }}-\${{ hashFiles('**/*.nix', '**/flake.lock') }}
        save: \${{ github.ref_name == github.event.repository.default_branch }}
    - uses: nicknovitski/nix-develop@v1
    # --frozen-lockfile: CI must never mutate the lockfile. Retried because it
    # reaches the npm registry, which fails independently of the diff.
    - name: Install
      shell: bash
      run: |
        for attempt in 1 2 3; do
          bun install --frozen-lockfile && exit 0
          echo "::warning::bun install attempt $attempt failed; retrying"
          sleep $((attempt * 10))
        done
        exit 1
`;

const NX_AFFECTED_ENV = `        env:
          NX_BASE: \${{ github.event_name == 'pull_request' && format('origin/{0}', github.base_ref) || github.event.before }}
          NX_HEAD: \${{ github.sha }}`;

// The task runner's local cache, carried between runs so unchanged tasks
// replay instead of re-running. Each job keeps its own entry.
const cacheStep = (config: ShoemakerConfig, job: string) => {
  const key = `${config.taskRunner}-${job}-\${{ runner.os }}-`;

  return `      - uses: actions/cache@v6
        with:
          path: ${config.taskRunner === 'nx' ? '.nx/cache' : '.turbo/cache'}
          key: ${key}\${{ github.sha }}
          restore-keys: ${key}`;
};

const lintSteps = (config: ShoemakerConfig) =>
  config.taskRunner === 'nx'
    ? `      - run: bunx nx affected -t lint:check
${NX_AFFECTED_ENV}
      - run: bunx nx run ${config.name}:lint:check:root`
    : `      - run: bunx turbo run lint:check '//#lint:check:root' --affected --continue=dependencies-successful`;

// Per-package tests through the task runner (cached, affected only), plus
// the builds, which nothing else exercises.
const testSteps = (config: ShoemakerConfig) =>
  config.taskRunner === 'nx'
    ? `      - run: bunx nx affected -t test build
${NX_AFFECTED_ENV}`
    : `      - run: bunx turbo run test build --affected --continue=dependencies-successful`;

const ciWorkflow = (config: ShoemakerConfig) => `name: CI

on:
  push:
    branches: [main]
  pull_request:

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

env:
  TURBO_TELEMETRY_DISABLED: 1
  NX_NO_CLOUD: true

jobs:
  lint:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
        with:
          # Affected detection diffs against the base commit.${
            hasWiki(config)
              ? `
          # wiki:check reads the commits since each page's \`verified\`.`
              : ''
          }
          fetch-depth: 0
      - uses: ./.github/actions/setup
${cacheStep(config, 'lint')}
      # Fails when generated tooling files were hand-edited or the repo is
      # behind shoemaker.config.ts; fix with \`shoemaker sync\`.
      - run: bunx shoemaker sync --check --allow-dirty
${lintSteps(config)}

  test:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: ./.github/actions/setup
${cacheStep(config, 'test')}
${testSteps(config)}
`;

export const ci: Generator = (ctx) =>
  ctx.config.ci === 'github'
    ? {
        files: [
          owned('.github/actions/setup/action.yml', SETUP_ACTION),
          owned('.github/workflows/ci.yml', ciWorkflow(ctx.config)),
        ],
      }
    : {};

const CHANGESET_README = `# Changesets

Run \`bun run changeset\` to describe a change that should ship in the next
release; \`bun run changeset:version\` applies the pending changesets.
See https://github.com/changesets/changesets for the full workflow.
`;

const changesetConfig = (config: ShoemakerConfig) => {
  const base = {
    changelog: [
      '@changesets/changelog-github',
      { repo: githubRepository(config) },
    ],
    commit: false,
    fixed: [],
    linked: [],
    access: 'restricted',
    baseBranch: 'main',
    updateInternalDependencies: 'patch',
    ignore: [],
  };

  // Apps are private packages; an Android release starts from the tag
  // `changeset tag` gives its new version.
  return Array.some(config.apps, (app) => app.androidRelease !== undefined)
    ? { ...base, privatePackages: { version: true, tag: true } }
    : base;
};

export const changesets: Generator = (ctx) =>
  ctx.config.features.changesets
    ? {
        files: [
          seedJson('.changeset/config.json', changesetConfig(ctx.config)),
          seed('.changeset/README.md', CHANGESET_README),
        ],
      }
    : {};
