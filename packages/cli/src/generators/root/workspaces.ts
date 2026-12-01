import { Array as Arr, pipe } from 'effect';

import {
  hasTheme,
  type Rendering,
  renderingOf,
  THEME_PACKAGE,
  type ShoemakerConfig,
} from '../../config/schema.ts';
import type { GenContext } from '../../engine/types.ts';
import { contractName } from '../apps/mount.ts';

// The folders workspace packages live in (`apps/*`, `packages/*`). Root
// tooling covers everything else; each package checks itself.
export const WORKSPACE_ROOTS = ['apps', 'packages'];

export interface Workspace {
  readonly dir: string;
  readonly name: string;
  readonly kind:
    | ShoemakerConfig['apps'][number]['kind']
    | ShoemakerConfig['packages'][number]['kind']
    | 'theme';
  // foldkit and effect-ui apps only.
  readonly rendering?: Rendering;
}

// Every workspace package shoemaker generates, in a stable order. Renderers that
// list packages (vitest projects, nx project.json stubs, knip) read this.
export const workspaces = (ctx: GenContext): ReadonlyArray<Workspace> => [
  ...Arr.map(ctx.config.apps, (app) => ({
    dir: `apps/${app.name}`,
    name: ctx.pkg(app.name),
    kind: app.kind,
    ...(app.kind === 'foldkit' || app.kind === 'effect-ui'
      ? { rendering: renderingOf(app) }
      : {}),
  })),
  ...Arr.map(ctx.config.packages, (pkg) => ({
    dir: `packages/${pkg.name}`,
    name: ctx.pkg(pkg.name),
    kind: pkg.kind,
  })),
  // Each effect-api app's contract is a library package of its own.
  ...pipe(
    ctx.config.apps,
    Arr.filter((app) => app.kind === 'effect-api'),
    Arr.map((app) => ({
      dir: `packages/${contractName(app)}`,
      name: ctx.pkg(contractName(app)),
      kind: 'library' as const,
    })),
  ),
  ...(hasTheme(ctx.config)
    ? [
        {
          dir: `packages/${THEME_PACKAGE}`,
          name: ctx.pkg(THEME_PACKAGE),
          kind: 'theme' as const,
        },
      ]
    : []),
];
