import { Array as Arr, Record as Rec, String as Str } from 'effect';

import { hasEffectUi, type ShoemakerConfig } from '../../config/schema.ts';
import type { GenContext, Generator, Renderer } from '../../engine/types.ts';
import { effectFamily } from '../../versions.ts';
import { hasOpenspec, OPENSPEC_PACKAGE } from '../openspec/index.ts';
import { catalogDeps, hasApp, jsonMerge } from '../shared.ts';
import { WORKSPACE_ROOTS } from './workspaces.ts';

const BUN_VERSION = '1.4.5';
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
  'vitest',
  // vitest's required peer; listed so its version comes from the catalog.
  'vite',
  ...(config.secrets === 'varlock' ? ['varlock'] : []),
  ...(config.features.changesets
    ? ['@changesets/changelog-github', '@changesets/cli']
    : []),
  ...(hasOpenspec(config) ? [OPENSPEC_PACKAGE] : []),
];

// Every repo pins these even when only packages use them (effect,
// @effect/vitest), so the catalog is the one place versions live.
export const rootTooling: Generator = (ctx) => ({
  catalog: [...rootDevDependencies(ctx.config), 'effect', '@effect/vitest'],
});

// The root lints every file outside the workspace packages, which lint
// themselves; oxlint already skips what .gitignore does.
const ROOT_LINT_SCOPE = Arr.join(
  [...Arr.map(WORKSPACE_ROOTS, (root) => `--ignore-pattern '${root}/**'`), '.'],
  ' ',
);

const scripts = (config: ShoemakerConfig) => ({
  prepare: 'effect-tsgo patch --oxlint',
  typecheck: 'tsc --noEmit',
  test: 'vitest run',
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
  ...(config.features.changesets
    ? {
        changeset: 'changeset',
        'changeset:status': 'changeset status',
        'changeset:version': 'changeset version && bun install --lockfile-only',
      }
    : {}),
  // For shells without the flake's `openspec`; the variable keeps the skills
  // out of the home directory there too.
  ...(hasOpenspec(config)
    ? { openspec: 'OPENSPEC_SKILLS_SCOPE=project openspec' }
    : {}),
  'update:all': 'nlx taze major -r -I',
  'update:nix-flake': 'nix flake update',
});

// Generators' files merge before renderers', so the skeleton is a generator
// contribution: its key order wins over fragments other generators add
// (infra scripts), and the renderer only fills in the catalog.
export const rootPackageJson: Generator = (ctx) => ({
  files: [
    jsonMerge('package.json', {
      name: ctx.config.name,
      private: true,
      ...(ctx.config.description === ''
        ? {}
        : { description: ctx.config.description }),
      type: 'module',
      workspaces: {
        packages: Arr.map(WORKSPACE_ROOTS, (root) => `${root}/*`),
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
});

const isAlchemyPackage = (name: string) =>
  name === 'alchemy' ||
  Str.startsWith('@alchemy.run/')(name) ||
  Str.startsWith('@distilled.cloud/')(name);

// Sorted, as bun writes them back.
// - Transitive @effect/* caret ranges drift ahead of the exact effect pin,
//   which effect-versions:check rejects.
// - Effect UI packages peer on `@effect/ui@^0.0.0` (devtools on
//   `@effect/ui-kit` too), which npm can't serve, so the overrides keep those
//   peers on the pinned snapshots.
// - Alchemy packages depend on each other at their own preview builds, so
//   every one the repo installs is held to the commit the catalog pins,
//   with the @distilled.cloud SDKs they pin.
const overrides = (ctx: GenContext, catalog: ReadonlyArray<string>) =>
  Rec.fromEntries(
    Arr.sortWith(
      [
        ...Arr.map(
          effectFamily,
          (name) => [name, ctx.version('effect')] as const,
        ),
        ...(hasEffectUi(ctx.config)
          ? [['@effect/ui', ctx.version('@effect/ui')] as const]
          : []),
        ...(hasApp(ctx.config, 'effect-ui')
          ? [['@effect/ui-kit', ctx.version('@effect/ui-kit')] as const]
          : []),
        ...Arr.map(
          Arr.filter(catalog, isAlchemyPackage),
          (name) => [name, ctx.version(name)] as const,
        ),
      ],
      ([name]) => name,
      Str.Order,
    ),
  );

export const rootCatalog: Renderer = (ctx, aggregate) => [
  jsonMerge('package.json', {
    workspaces: {
      catalog: Rec.fromEntries(
        Arr.map(
          aggregate.catalog,
          (name) => [name, ctx.version(name)] as const,
        ),
      ),
    },
    overrides: overrides(ctx, aggregate.catalog),
  }),
];
