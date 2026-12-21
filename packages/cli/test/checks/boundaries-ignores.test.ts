import { assert, describe, it } from '@effect/vitest';
import { Array, Effect } from 'effect';

import {
  findDirectives,
  lintIgnoresCheck,
} from '../../src/checks/lint-ignores.ts';
import { packageBoundariesCheck } from '../../src/checks/package-boundaries.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';
import { compactJsonFiles } from './helpers.ts';

describe('package-boundaries check', () => {
  const files = (webDeps: Record<string, string>) =>
    compactJsonFiles({
      'package.json': { name: 'demo', workspaces: ['apps/*', 'packages/*'] },
      'apps/api/package.json': { name: '@demo/api' },
      'apps/web/package.json': { name: '@demo/web', dependencies: webDeps },
      'packages/lib/package.json': { name: '@demo/lib' },
    });

  it.effect('passes when apps are leaves', () =>
    Effect.gen(function* () {
      const leaves = yield* files({ '@demo/lib': 'workspace:*' });
      const result = yield* packageBoundariesCheck.run(makeMemoryRepo(leaves));
      assert.isTrue(result.ok);
      assert.include(result.report, '4 packages, 2 apps');
    }),
  );

  it.effect('fails when anything depends on an app', () =>
    Effect.gen(function* () {
      const onApp = yield* files({ '@demo/api': 'workspace:*' });
      const result = yield* packageBoundariesCheck.run(makeMemoryRepo(onApp));
      assert.isFalse(result.ok);
      assert.include(
        result.report,
        'apps/web/package.json -> dependencies."@demo/api" (apps/api)',
      );
    }),
  );

  it.effect('lets a site depend on the API it mounts at /api', () =>
    Effect.gen(function* () {
      const site = yield* files({
        '@demo/api': 'workspace:*',
        '@tanstack/react-start': 'catalog:',
      });

      const result = yield* packageBoundariesCheck.run(
        makeMemoryRepo({ ...site, 'apps/web/src/routes/api.$.ts': '' }),
      );

      assert.isTrue(result.ok);
      assert.include(
        result.report,
        'Allowed: apps/web mounts @demo/api (apps/api) at /api.',
      );
    }),
  );

  it.effect('still fails a site without an /api route', () =>
    Effect.gen(function* () {
      const site = yield* files({
        '@demo/api': 'workspace:*',
        '@tanstack/react-start': 'catalog:',
      });

      const result = yield* packageBoundariesCheck.run(makeMemoryRepo(site));
      assert.isFalse(result.ok);
    }),
  );
});

describe('lint-ignores check', () => {
  it('tells described directives from bare ones', () => {
    const found = findDirectives(
      'a.ts',
      Array.join(
        [
          '// oxlint-disable-next-line no-console -- debugging output for the CLI',
          '// eslint-disable-next-line no-console',
          '/* oxlint-disable max-lines */',
          '// @ts-expect-error upstream types are wrong',
          '// @ts-ignore',
          '// biome-ignore lint/style: generated',
          'const re = /oxlint-disable/;',
        ],
        '\n',
      ),
    );

    assert.deepStrictEqual(
      Array.map(found, (d) => [d.line, d.name, d.described]),
      [
        [1, 'oxlint-disable', true],
        [2, 'eslint-disable', false],
        [3, 'oxlint-disable', false],
        [4, '@ts-expect-error', true],
        [5, '@ts-ignore', false],
        [6, 'biome-ignore', true],
      ],
    );
  });

  it.effect('reports every directive and fails on undescribed ones', () =>
    Effect.gen(function* () {
      const result = yield* lintIgnoresCheck.run(
        makeMemoryRepo({
          'src/a.ts':
            '// oxlint-disable-next-line no-console\nconsole.log(1);\n',
          'src/b.ts': '// oxfmt-ignore keep the table aligned\nconst t = 1;\n',
          'node_modules/x/index.js': '// eslint-disable-next-line\n',
          'dist/out.js': '// @ts-nocheck\n',
          '.gitignore': 'dist\n',
        }),
      );

      assert.isFalse(result.ok);
      assert.include(result.report, '- Directives: 2');
      assert.include(result.report, 'MISSING REASON `src/a.ts:1`');
    }),
  );
});
