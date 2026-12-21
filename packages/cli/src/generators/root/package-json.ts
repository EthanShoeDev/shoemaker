import { Array, Record, String } from 'effect';

import {
  hasAgentToolingSync,
  type ShoemakerConfig,
} from '../../config/schema.ts';
import type { GenContext, Generator, Renderer } from '../../engine/types.ts';
import { effectFamily, isAlchemyPackage } from '../../versions.ts';
import { hasOpenspec, OPENSPEC_PACKAGE } from '../openspec/index.ts';
import { catalogDeps, jsonMerge } from '../shared.ts';
import { wikiDevDependencies } from '../wiki/index.ts';
import { agentToolingScripts, RULESYNC_PACKAGE } from './agent-tooling.ts';
import { WORKSPACE_ROOTS } from './workspaces.ts';

const BUN_VERSION = '1.5.0';
export const PACKAGE_MANAGER = `bun@${BUN_VERSION}`;

// What the root itself runs: linters, formatters, checkers and the configs
// root-level *.ts files import. The root depends on no internal workspace
// package (turbo would hash that package's whole closure into every task).
export const rootDevDependencies = (config: ShoemakerConfig) => [
  '@effect/tsgo',
  'shoemaker',
  'shoemaker-knip-config',
  'shoemaker-oxfmt-config',
  'shoemaker-oxlint-config',
  'shoemaker-typescript-config',
  '@types/node',
  'bun-types',
  'jscpd',
  'knip',
  'oxfmt',
  'oxlint',
  'oxlint-tsgolint',
  config.taskRunner,
  'typescript',
  // vite is vitest's required peer; listed so its version comes from the catalog.
  ...(config.testRunner === 'bun' ? [] : ['vitest', 'vite']),
  ...(config.features.changesets
    ? ['@changesets/changelog-github', '@changesets/cli']
    : []),
  ...(hasOpenspec(config) ? [OPENSPEC_PACKAGE] : []),
  ...(hasAgentToolingSync(config) ? [RULESYNC_PACKAGE] : []),
  ...wikiDevDependencies(config),
];

// Every repo pins these even when only packages use them (effect,
// @effect/vitest), so the catalog is the one place versions live.
export const rootTooling: Generator = (ctx) => ({
  catalog: [
    ...rootDevDependencies(ctx.config),
    'effect',
    ...(ctx.config.testRunner === 'bun' ? [] : ['@effect/vitest']),
  ],
  ignore: ctx.config.ignore ?? [],
});

// The root lints every file outside the workspace packages, which lint
// themselves; oxlint already skips what .gitignore does.
const ROOT_LINT_SCOPE = Array.join(
  [
    ...Array.map(WORKSPACE_ROOTS, (root) => `--ignore-pattern '${root}/**'`),
    '.',
  ],
  ' ',
);

const scripts = (config: ShoemakerConfig) => {
  const root: Record<string, string> = {
    prepare: 'effect-tsgo patch --oxlint',
    typecheck: 'tsc --noEmit',
    // Bun runs the packages' tests; the root has none of its own.
    test: config.testRunner === 'bun' ? 'bun test packages' : 'vitest run',
    clean: config.taskRunner === 'nx' ? 'rm -rf .nx' : 'rm -rf .turbo',
    'oxlint:check': `oxlint -c oxlint.config.ts ${ROOT_LINT_SCOPE}`,
    'oxlint:fix': `oxlint -c oxlint.config.ts --fix ${ROOT_LINT_SCOPE}`,
    'oxlint:fix:fix-suggestions':
      'oxlint -c oxlint.config.ts --fix --fix-suggestions .',
    'oxlint:unsafe:fix': 'oxlint -c oxlint.config.ts --fix-dangerously .',
    'oxfmt:check': 'oxfmt -c oxfmt.config.ts --check .',
    'oxfmt:fix': 'oxfmt -c oxfmt.config.ts --write .',
    'jscpd:check': 'jscpd --config .jscpd.json',
    'knip:check': 'knip --no-config-hints --cache',
    'knip:fix:danger': 'knip --fix --no-config-hints --cache',
    'catalog:check': 'shoemaker check catalog',
    'catalog:fix': 'shoemaker check catalog --fix',
    'effect-versions:check': 'shoemaker check effect-versions',
    'nix:fmt:check': 'shoemaker check nix-fmt',
    'nix:fmt:fix': 'shoemaker check nix-fmt --fix',
    'ts-coverage:check': 'shoemaker check ts-coverage',
    'shoemaker:sync': 'shoemaker sync',
  };

  if (hasAgentToolingSync(config)) Object.assign(root, agentToolingScripts);

  if (config.features.changesets) {
    root.changeset = 'changeset';
    root['changeset:status'] = 'changeset status';
    root['changeset:version'] =
      'changeset version && bun install --lockfile-only';
  }

  // For shells without the flake's `openspec`; the variable keeps the skills
  // out of the home directory there too.
  if (hasOpenspec(config)) {
    root.openspec = 'OPENSPEC_SKILLS_SCOPE=project openspec';
  }

  root['update:all'] = 'nlx taze major -r -I';
  root['update:nix-flake'] = 'nix flake update';

  return root;
};

// Generators' files merge before renderers', so the skeleton is a generator
// contribution: its key order wins over fragments other generators add
// (infra scripts), and the renderer only fills in the catalog.
export const rootPackageJson: Generator = (ctx) => {
  const head: Record<string, string | boolean> = {
    name: ctx.config.name,
    private: true,
  };

  if (ctx.config.description !== '') head.description = ctx.config.description;

  return {
    files: [
      jsonMerge('package.json', {
        ...head,
        type: 'module',
        workspaces: {
          packages: Array.map(WORKSPACE_ROOTS, (root) => `${root}/*`),
        },
        scripts: scripts(ctx.config),
        devDependencies: catalogDeps(rootDevDependencies(ctx.config)),
        // Filled in, sorted, by rootCatalog, which sees every package the
        // repo installs; the empty object keeps its place in the skeleton.
        overrides: {},
        engines: { node: '^22.18.0 || ^24.0.0 || >=26.0.0' },
        // Turbo reads `devEngines` and will drop the top-level field in a
        // future major; tools that only know `packageManager` still read it.
        devEngines: {
          packageManager: { name: 'bun', version: BUN_VERSION },
        },
        packageManager: PACKAGE_MANAGER,
      }),
    ],
  };
};

// Sorted, as bun writes them back.
// - Transitive @effect/* caret ranges drift ahead of the exact effect pin,
//   which effect-versions:check rejects.
// - Alchemy packages depend on each other at exact versions, so every one
//   the repo installs, generated or added by the repo, is held to the
//   release the catalog pins, with the @distilled.cloud SDKs they pin.
const overrides = (ctx: GenContext, catalog: ReadonlyArray<string>) =>
  Record.fromEntries(
    Array.sortWith(
      [
        ...Array.map(
          effectFamily,
          (name) => [name, ctx.version('effect')] as const,
        ),
        ...Array.map(
          Array.filter(catalog, isAlchemyPackage),
          (name) => [name, ctx.version(name)] as const,
        ),
      ],
      ([name]) => name,
      String.Order,
    ),
  );

export const rootCatalog: Renderer = (ctx, aggregate) => [
  jsonMerge('package.json', {
    workspaces: {
      catalog: Record.fromEntries(
        Array.map(
          aggregate.catalog,
          (name) => [name, ctx.version(name)] as const,
        ),
      ),
    },
    overrides: overrides(ctx, aggregate.catalog),
  }),
];
