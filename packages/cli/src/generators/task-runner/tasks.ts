import { Array, pipe } from 'effect';

import {
  hasAgentToolingSync,
  type RootCheck,
  type ShoemakerConfig,
} from '../../config/schema.ts';
import type { GenContext, Generator } from '../../engine/types.ts';
import { workspaces } from '../root/workspaces.ts';
import type { TaskDef } from './model.ts';

const oxlintInputs = [
  '$TURBO_DEFAULT$',
  '!**/*.md',
  '$TURBO_ROOT$/oxlint.config.ts',
];

// Every TypeScript file, packages' too: the root tsconfig reaches any root
// folder, and alchemy.run.ts imports Worker sources from packages. Turbo
// applies `!` exclusions over every include, so excluding apps/ would drop
// those imports from the cache key.
export const TS_INPUTS = ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'];
const rootTsInputs = [...TS_INPUTS, 'tsconfig.json'];

const manifests = [
  'package.json',
  'apps/*/package.json',
  'packages/*/package.json',
];

// Leaf commands every workspace package runs. Under turbo they are defined
// once, here, instead of copied into every package.json.
export const packageCommands = {
  clean: ['rm', '-rf', 'dist', '.turbo'],
  typecheck: ['tsc', '--noEmit'],
  test: ['vitest', 'run'],
  // A package whose sources the repo exempts (code kept in upstream's style)
  // has nothing left to lint, which is not an error.
  'oxlint:check': [
    'oxlint',
    '-c',
    '../../oxlint.config.ts',
    '--no-error-on-unmatched-pattern',
    '.',
  ],
  'oxlint:fix': [
    'oxlint',
    '-c',
    '../../oxlint.config.ts',
    '--no-error-on-unmatched-pattern',
    '--fix',
    '.',
  ],
};

export type PackageCommand = keyof typeof packageCommands;

// `bun test` under testRunner 'bun', which has no per-package config to read.
// Bun fails a package with no tests, which an adopted library may not have yet.
export const testCommand = (config: ShoemakerConfig) =>
  config.testRunner === 'bun'
    ? ['bun', 'test', '--pass-with-no-tests']
    : packageCommands.test;

// Overrides that opt one package out of shared commands it has nothing to
// run them on; its package.json must pass the same names as `optOut`.
export const optOutTasks = (
  pkg: string,
  names: ReadonlyArray<PackageCommand>,
): ReadonlyArray<TaskDef> =>
  Array.map(names, (name) => ({ name, package: pkg, command: null }));

const packageTasks = (ctx: GenContext): ReadonlyArray<TaskDef> => [
  {
    name: 'transit',
    dependsOn: ['^transit'],
    comment:
      'Tests, typecheck and type-aware lint read workspace sources, not build\noutput, so they depend on this no-op instead of `^build`: dependency\nhashes still flow in, nothing gets built.',
  },
  {
    name: 'build',
    dependsOn: ['^build'],
    outputs: ['dist/**', '.output/**'],
  },
  {
    name: 'dev',
    cache: false,
    persistent: true,
    comment:
      'Internal packages export source, so a dev server builds nothing first.',
  },
  {
    name: 'typecheck',
    command: packageCommands.typecheck,
    dependsOn: ['^transit'],
    inputs: ['$TURBO_DEFAULT$', '!**/*.md'],
  },
  {
    name: 'test',
    command: testCommand(ctx.config),
    dependsOn: ['^transit'],
  },
  {
    name: 'clean',
    command: packageCommands.clean,
    cache: false,
  },
  {
    name: 'oxlint:check',
    command: packageCommands['oxlint:check'],
    dependsOn: ['^transit'],
    inputs: oxlintInputs,
    comment:
      'oxlint runs per package so an edit re-lints only the packages whose\nsources or type dependencies changed. Type-aware rules read dependency\ntypes, so the `^transit` edge carries their hashes.',
  },
  {
    name: 'oxlint:fix',
    command: packageCommands['oxlint:fix'],
    inputs: oxlintInputs,
    cache: false,
    comment:
      'Fixers are never cached: a hit on the pre-fix hash would replay the old\nrun and leave the files unfixed.',
  },
  {
    name: 'lint:check',
    aggregate: true,
    dependsOn: ['oxlint:check', 'typecheck', '//#lint:check:root'],
  },
  {
    name: 'lint',
    aggregate: true,
    dependsOn: ['oxlint:fix', 'typecheck', '//#lint:root'],
  },
];

const ownChecks = (ctx: GenContext): ReadonlyArray<RootCheck> =>
  ctx.config.checks ?? [];

// The task itself comes from the agent tooling generator.
const agentChecks = (ctx: GenContext) =>
  hasAgentToolingSync(ctx.config) ? ['agents:check'] : [];

// oxlint-disable-next-line indirection/no-needless-indirection -- one of two parallel lists, kept side by side so a check and its fix stay in step
const rootChecks = (ctx: GenContext) => [
  'typecheck',
  'oxlint:check',
  'oxfmt:check',
  'jscpd:check',
  'knip:check',
  'catalog:check',
  'effect-versions:check',
  'nix:fmt:check',
  'ts-coverage:check',
  ...agentChecks(ctx),
  ...Array.map(ownChecks(ctx), (c) => c.check),
];

// oxlint-disable-next-line indirection/no-needless-indirection -- one of two parallel lists, kept side by side so a check and its fix stay in step
const rootFixes = (ctx: GenContext) => [
  'typecheck',
  'oxlint:fix',
  'oxfmt:fix',
  'jscpd:check',
  'knip:fix:danger',
  'catalog:fix',
  'effect-versions:check',
  'nix:fmt:fix',
  'ts-coverage:check',
  ...agentChecks(ctx),
  ...Array.map(ownChecks(ctx), (c) => c.fix ?? c.check),
];

const root = (task: Omit<TaskDef, 'root'>): TaskDef => ({
  ...task,
  root: true,
});

// The tasks for a check the repo owns. With no `inputs` it reads the whole
// tree, so it is never cached.
const ownCheckTasks = (check: RootCheck): ReadonlyArray<TaskDef> => [
  root(
    check.inputs === undefined
      ? { name: check.check, cache: false }
      : { name: check.check, inputs: check.inputs },
  ),
  ...(check.fix === undefined ? [] : [root({ name: check.fix, cache: false })]),
];

const rootTasks = (ctx: GenContext): ReadonlyArray<TaskDef> => [
  root({
    name: 'lint:check:root',
    aggregate: true,
    dependsOn: Array.map(rootChecks(ctx), (name) => `//#${name}`),
    comment:
      '=== Root-only tasks (bodies live in root package.json scripts) ===\nRepo-wide checkers. Packages reach them through `lint:check`; CI runs\n`//#lint:check:root` directly so they run even when no package changed.',
  }),
  root({
    name: 'lint:root',
    aggregate: true,
    dependsOn: Array.map(rootFixes(ctx), (name) => `//#${name}`),
  }),
  root({
    name: 'typecheck',
    inputs: rootTsInputs,
    comment:
      'The root package checks every file outside the packages (configs,\nstacks, scripts); every package checks itself.',
  }),
  root({ name: 'oxlint:check', inputs: rootTsInputs }),
  root({ name: 'oxlint:fix', inputs: rootTsInputs, cache: false }),
  root({ name: 'oxfmt:check' }),
  root({
    name: 'oxfmt:fix',
    dependsOn: [
      '//#oxlint:fix',
      '//#catalog:fix',
      ...pipe(
        workspaces(ctx),
        // The theme package is CSS only and has no oxlint:fix to wait on.
        Array.filter((w) => w.kind !== 'theme'),
        Array.map((w) => `${w.name}#oxlint:fix`),
      ),
    ],
    cache: false,
    comment:
      'Fixers that write the same files run one after another: oxlint and\ncatalog fixes first, then oxfmt formats what they wrote, then knip. knip\ngoes last so no other fix pulls it in.',
  }),
  root({ name: 'jscpd:check' }),
  root({
    name: 'knip:check',
    comment:
      '`knip:fix:danger` deletes what knip believes is dead; a missing entry in\nknip.ts makes it delete live code, so review its diff like a codemod.',
  }),
  root({ name: 'knip:fix:danger', dependsOn: ['//#oxfmt:fix'], cache: false }),
  root({ name: 'catalog:check', inputs: manifests }),
  root({ name: 'catalog:fix', cache: false }),
  root({ name: 'effect-versions:check', inputs: ['bun.lock'] }),
  // It formats every tracked .nix file, and the flake.lock pins the formatter.
  root({ name: 'nix:fmt:check', inputs: ['**/*.nix', 'flake.lock'] }),
  root({ name: 'nix:fmt:fix', cache: false }),
  // Which tsconfig includes what: every TypeScript file and every tsconfig.
  root({
    name: 'ts-coverage:check',
    inputs: [...TS_INPUTS, '**/tsconfig.json'],
  }),
  ...Array.flatMap(ownChecks(ctx), ownCheckTasks),
];

export const baseTasks: Generator = (ctx) => ({
  tasks: [...packageTasks(ctx), ...rootTasks(ctx)],
  catalog: [ctx.config.taskRunner],
  gitignore:
    ctx.config.taskRunner === 'nx' ? ['.nx/cache', '.nx/workspace-data'] : [],
});
