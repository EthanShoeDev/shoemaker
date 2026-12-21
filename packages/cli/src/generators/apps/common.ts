import { Array, pipe, String } from 'effect';

import type { App, Package } from '../../config/schema.ts';
import type {
  Contribution,
  GenContext,
  Generator,
} from '../../engine/types.ts';
import { owned } from '../shared.ts';

// Building blocks the app and library generators share. Each kind module
// exports a `(ctx, unit) => Contribution` builder; `forApps` / `forPackages`
// turn it into a `Generator` over every app (or package) of that kind.

export type Unit = App | Package;

export const appDir = (app: Unit) => `apps/${app.name}`;

export const packageDir = (pkg: { readonly name: string }) =>
  `packages/${pkg.name}`;

// Every workspace package typechecks with TS 7 `tsc` and tests with vitest.
// Under bun's isolated linker a package only sees what it declares, so the
// toolchain is listed per package rather than relied on from the root.
export const toolchainDevDependencies = [
  '@types/node',
  'typescript',
  'vitest',
] as const;

export const effectTestDevDependencies = [
  ...toolchainDevDependencies,
  '@effect/vitest',
  'bun-types',
] as const;

// Under testRunner 'bun' a package tests with `bun:test`, whose types come
// from bun-types.
export const bunTestDevDependencies = [
  '@types/node',
  'typescript',
  'bun-types',
] as const;

// Catalog names for a package: its own deps plus the tsconfig base that
// `workspacePackageJson` always adds.
export const catalogOf = (...groups: ReadonlyArray<ReadonlyArray<string>>) =>
  Array.dedupe([...groups.flat(), 'shoemaker-typescript-config']);

export const mergeContributions = (
  contributions: ReadonlyArray<Contribution>,
): Contribution => ({
  files: Array.flatMap(contributions, (c) => c.files ?? []),
  tasks: Array.flatMap(contributions, (c) => c.tasks ?? []),
  env: Array.flatMap(contributions, (c) => c.env ?? []),
  catalog: Array.dedupe(Array.flatMap(contributions, (c) => c.catalog ?? [])),
  nixPackages: Array.flatMap(contributions, (c) => c.nixPackages ?? []),
  gitignore: Array.flatMap(contributions, (c) => c.gitignore ?? []),
  ignore: Array.flatMap(contributions, (c) => c.ignore ?? []),
});

export const forApps =
  (
    kind: App['kind'],
    build: (ctx: GenContext, app: App) => Contribution,
  ): Generator =>
  (ctx) =>
    mergeContributions(
      pipe(
        ctx.config.apps,
        Array.filter((app) => app.kind === kind),
        Array.map((app) => build(ctx, app)),
      ),
    );

export const forPackages =
  (
    kind: Package['kind'],
    build: (ctx: GenContext, pkg: Package) => Contribution,
  ): Generator =>
  (ctx) =>
    mergeContributions(
      pipe(
        ctx.config.packages,
        Array.filter((pkg) => pkg.kind === kind),
        Array.map((pkg) => build(ctx, pkg)),
      ),
    );

export interface VitestOptions {
  readonly include?: ReadonlyArray<string>;
  // Extra `test` entries, pre-rendered as `key: value` TypeScript.
  readonly extra?: ReadonlyArray<string>;
  // `mts` in packages that are not `"type": "module"` (Expo), so Vite loads
  // the config as ESM.
  readonly extension?: 'ts' | 'mts';
  // Merge the package's vite.config.ts, which a vitest.config replaces.
  readonly mergeViteConfig?: boolean;
  // Vite plugins the tests run with: each an import line and the expression
  // that goes in `plugins`.
  readonly plugins?: ReadonlyArray<{
    readonly imports: string;
    readonly call: string;
  }>;
}

const testBlock = (options: VitestOptions, indent: string) => {
  const include = pipe(
    options.include ?? ['test/**/*.test.{ts,tsx}'],
    Array.map((pattern) => `'${pattern}'`),
    Array.join(', '),
  );

  return `${indent}test: {
${pipe(
  [`include: [${include}]`, ...(options.extra ?? [])],
  Array.map((entry) => `${indent}  ${entry},`),
  Array.join('\n'),
)}
${indent}},`;
};

const pluginsEntry = (options: VitestOptions) =>
  options.plugins === undefined || options.plugins.length === 0
    ? ''
    : `  plugins: [${pipe(
        options.plugins,
        Array.map((plugin) => plugin.call),
        Array.join(', '),
      )}],\n`;

// A project config, so the root vitest `projects` list can hold every
// package; Vitest names each project after its package.json name.
export const vitestConfig = (dir: string, options: VitestOptions = {}) => {
  const pluginImports = pipe(
    options.plugins ?? [],
    Array.map((plugin) => `${plugin.imports}\n`),
    Array.join(''),
  );

  return owned(
    `${dir}/vitest.config.${options.extension ?? 'ts'}`,
    options.mergeViteConfig === true
      ? `import { defineProject, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.ts';

// A vitest.config replaces vite.config, so merge it: tests run with the same
// plugins as the build.
export default mergeConfig(
  viteConfig,
  defineProject({
${testBlock(options, '    ')}
  }),
);
`
      : `${pluginImports}import { defineProject } from 'vitest/config';

export default defineProject({
${pluginsEntry(options)}${testBlock(options, '  ')}
});
`,
  );
};

export const pascalCase = (name: string) =>
  pipe(name, String.split('-'), Array.map(String.capitalize), Array.join(''));
