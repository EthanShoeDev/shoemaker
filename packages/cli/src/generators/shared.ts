import { Array, pipe, Record, type Schema, String } from 'effect';

import { isExpoKind, type ShoemakerConfig } from '../config/schema.ts';
import { type GenContext, GeneratedFile } from '../engine/types.ts';
import type { Jsonc } from './task-runner/jsonc.ts';
import {
  type PackageCommand,
  packageCommands,
  testCommand,
} from './task-runner/tasks.ts';

// Helpers shared by every generator area. Keep these small and boring: each
// generator should read like the file it produces.

export const owned = (path: string, content: string) =>
  GeneratedFile.Text({ path, strategy: 'owned', content });

export const seed = (
  path: string,
  content: string,
  formerPaths: ReadonlyArray<string> = [],
) => GeneratedFile.Text({ path, strategy: 'seed', content, formerPaths });

export const managed = (path: string, content: string) =>
  GeneratedFile.Text({ path, strategy: 'managed', content });

export const ownedJson = (path: string, json: Schema.JsonObject) =>
  GeneratedFile.Json({ path, strategy: 'owned', json });

export const seedJson = (path: string, json: Schema.JsonObject) =>
  GeneratedFile.Json({ path, strategy: 'seed', json });

// turbo.jsonc takes trailing commas; `.json` files (nx, .vscode) do not.
export const ownedJsonc = (path: string, jsonc: Jsonc) =>
  GeneratedFile.Jsonc({
    path,
    strategy: 'owned',
    jsonc,
    trailingCommas: !String.endsWith('.json')(path),
  });

// Keys shoemaker owns in a JSON file the user also edits (package.json).
export const jsonMerge = (path: string, json: Schema.JsonObject) =>
  GeneratedFile.Merge({ path, strategy: 'json-merge', json });

// A managed region. `comment` is the line-comment token of the file type
// (`//`, `#`, or `<!--` for markdown, which closes with `-->`).
export const region = (id: string, body: string, comment = '//') => {
  const close = comment === '<!--' ? ' -->' : '';

  return Array.join(
    [
      `${comment} shoemaker:begin ${id}${close}`,
      String.replace(/\n$/u, '')(body),
      `${comment} shoemaker:end ${id}${close}`,
    ],
    '\n',
  );
};

// `{ react: 'catalog:' }` for each dependency name. Generators also list the
// names in `Contribution.catalog` so the root catalog pins them.
export const catalogDeps = (names: ReadonlyArray<string>) =>
  Record.fromEntries(
    Array.map(
      Array.sort(names, String.Order),
      (name) => [name, 'catalog:'] as const,
    ),
  );

// A workspace package's scripts. Turbo runs the shared leaf commands from
// turbo.jsonc, so packages only carry their own; nx runs package scripts, so
// there every package gets a copy. Aggregates (`lint`, `lint:check`) are
// task-runner tasks with no script.
export const packageScripts = (
  config: ShoemakerConfig,
  extra: Readonly<Record<string, string>> = {},
  optOut: ReadonlyArray<PackageCommand> = [],
) =>
  config.taskRunner === 'nx'
    ? {
        ...pipe(
          { ...packageCommands, test: testCommand(config) },
          Record.filter((_, name) => !optOut.includes(name)),
          Record.map((argv) => Array.join(argv, ' ')),
        ),
        ...extra,
      }
    : { ...extra };

export interface WorkspacePackage {
  // Directory relative to the repo root (`apps/web`, `packages/core`).
  readonly dir: string;
  // Unscoped name; the scope comes from the config.
  readonly name: string;
  readonly description?: string;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly dependencies?: ReadonlyArray<string>;
  readonly devDependencies?: ReadonlyArray<string>;
  // Other workspace packages (unscoped names) this package depends on.
  readonly workspaceDependencies?: ReadonlyArray<string>;
  readonly exports?: Readonly<Record<string, string>>;
  // Shared commands this package does not run (see `optOutTasks`).
  readonly optOut?: ReadonlyArray<PackageCommand>;
  // Expo apps are not ESM packages.
  readonly module?: boolean;
  // False when the package's tsconfig extends something other than
  // shoemaker-typescript-config (Expo extends expo/tsconfig.base).
  readonly sharedTsconfig?: boolean;
  readonly extra?: Readonly<Record<string, Schema.Json>>;
}

// package.json for a workspace package, as a json-merge file so later syncs
// update scripts and deps without touching keys the user added.
export const workspacePackageJson = (
  ctx: GenContext,
  pkg: WorkspacePackage,
) => {
  const scripts: Readonly<Record<string, string>> = packageScripts(
    ctx.config,
    pkg.scripts,
    pkg.optOut,
  );

  const json: Record<string, Schema.Json> = {
    name: ctx.pkg(pkg.name),
    version: '0.0.0',
    private: true,
  };

  if (pkg.module !== false) json.type = 'module';

  if (pkg.description !== undefined) json.description = pkg.description;

  if (pkg.exports !== undefined) {
    json.exports = { ...pkg.exports, './package.json': './package.json' };
  }

  if (!Record.isEmptyRecord(scripts)) json.scripts = scripts;

  json.dependencies = {
    ...Record.fromEntries(
      Array.map(
        Array.sort(pkg.workspaceDependencies ?? [], String.Order),
        (name) => [ctx.pkg(name), 'workspace:*'] as const,
      ),
    ),
    ...catalogDeps(pkg.dependencies ?? []),
  };

  json.devDependencies = catalogDeps([
    ...(pkg.sharedTsconfig === false ? [] : ['shoemaker-typescript-config']),
    ...(pkg.devDependencies ?? []),
  ]);

  return jsonMerge(`${pkg.dir}/package.json`, { ...json, ...pkg.extra });
};

// Build output a package's tsconfig leaves out: the rest of the package,
// any folder, is typechecked. The compiler already skips node_modules and
// dot-folders (.output, .tanstack, .expo).
export const PACKAGE_BUILD_OUTPUT = ['dist', 'coverage'];

// Per-package tsconfig extending the shared base. It covers the whole
// package, so a new folder is typechecked without a config change.
export const packageTsconfig = (
  dir: string,
  options: {
    readonly react?: boolean;
    readonly compilerOptions?: Schema.JsonObject;
  } = {},
) => {
  const tsconfig: Record<string, Schema.Json> = {
    extends: `shoemaker-typescript-config/${
      options.react === true ? 'tsconfig.react.json' : 'tsconfig.base.json'
    }`,
  };

  if (options.compilerOptions !== undefined) {
    tsconfig.compilerOptions = options.compilerOptions;
  }

  tsconfig.include = ['**/*'];
  tsconfig.exclude = PACKAGE_BUILD_OUTPUT;

  return ownedJson(`${dir}/tsconfig.json`, tsconfig);
};

export interface WithSecretsOptions {
  readonly stage?: string;
  readonly root?: string;
}

// The runner invocation for a repo with `secrets: 'infisical'`, carrying the
// configured alchemy profile when set. Switching to an upstream `alchemy shell`
// later means changing this helper and `withSecrets`.
export const shellRunner = (config: ShoemakerConfig) =>
  config.infra.kind === 'alchemy' && config.infra.profile !== undefined
    ? `alchemy-shell --profile ${config.infra.profile}`
    : 'alchemy-shell';

// Wrap a command so it runs with the stack's secrets loaded.
export const withSecrets = (
  config: ShoemakerConfig,
  command: string,
  options: WithSecretsOptions = {},
) => {
  if (config.secrets !== 'infisical') return command;

  const parts = [
    shellRunner(config),
    ...(options.stage === undefined ? [] : [`--stage ${options.stage}`]),
    ...(options.root === undefined
      ? []
      : [`-c ${options.root}/alchemy.run.ts`]),
  ];

  return `${Array.join(parts, ' ')} -- ${command}`;
};

export const hasApp = (
  config: ShoemakerConfig,
  kind: ShoemakerConfig['apps'][number]['kind'],
) => Array.some(config.apps, (app) => app.kind === kind);

// Any app that is an Expo project (`expo` or `effect-ui-native`).
export const hasExpoProject = (config: ShoemakerConfig) =>
  Array.some(config.apps, (app) => isExpoKind(app.kind));
