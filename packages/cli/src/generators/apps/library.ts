import type { Package } from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import { packageTsconfig, seed, workspacePackageJson } from '../shared.ts';
import {
  catalogOf,
  effectTestDevDependencies,
  forPackages,
  packageDir,
  pascalCase,
  vitestConfig,
} from './common.ts';

const dependencies = ['effect'];
const devDependencies = [...effectTestDevDependencies];

const indexSource = (ctx: GenContext, pkg: Package) => {
  const service = `${pascalCase(pkg.name)}Greeter`;
  return `import { Context, Effect, Layer } from 'effect';

// A starter service: swap the shape and layer for the package's real API.
export class ${service} extends Context.Service<
  ${service},
  { readonly greet: (name: string) => Effect.Effect<string> }
>()('${ctx.pkg(pkg.name)}/${service}') {}

export const ${service}Live = Layer.succeed(${service}, {
  greet: (name) => Effect.succeed(\`Hello, \${name}!\`),
});
`;
};

const testSource = (pkg: Package) => {
  const service = `${pascalCase(pkg.name)}Greeter`;
  return `import { assert, it } from '@effect/vitest';
import { Effect } from 'effect';

import { ${service}, ${service}Live } from '../src/index.ts';

it.effect('greets by name', () =>
  Effect.gen(function* () {
    const greeter = yield* ${service};
    const greeting = yield* greeter.greet('Ada');
    assert.strictEqual(greeting, 'Hello, Ada!');
  }).pipe(Effect.provide(${service}Live)),
);
`;
};

export const library = (ctx: GenContext, pkg: Package): Contribution => {
  const dir = packageDir(pkg);
  return {
    files: [
      workspacePackageJson(ctx, {
        dir,
        name: pkg.name,
        exports: { '.': './src/index.ts' },
        dependencies,
        devDependencies,
      }),
      packageTsconfig(dir),
      vitestConfig(dir),
      seed(`${dir}/src/index.ts`, indexSource(ctx, pkg)),
      seed(`${dir}/test/index.test.ts`, testSource(pkg)),
      seed(
        `${dir}/README.md`,
        `# ${ctx.pkg(pkg.name)}\n\nShared library for ${ctx.config.name}.\n`,
      ),
    ],
    catalog: catalogOf(dependencies, devDependencies),
  };
};

export const libraryGenerator = forPackages('library', library);
