import { assert, describe, it } from '@effect/vitest';
import { Array, Effect } from 'effect';

import {
  oxfmtConfigFormat,
  oxfmtSortImports,
  oxlintCliFlags,
  oxlintConfigFormat,
  oxlintNoWarn,
  oxlintSharedConfig,
  oxlintUnusedDirectives,
  retiredPlugins,
} from '../../src/doctor/lint.ts';
import { failures, jsonFiles } from './helpers.ts';

const shared =
  "import { defineShoemakerConfig } from 'shoemaker-oxlint-config';\nexport default defineShoemakerConfig({ scope: 'x' });\n";

const handRolled = (categories: string, options: string) =>
  `import { defineConfig } from 'oxlint';\nexport default defineConfig({\n  options: { ${options} },\n  categories: { ${categories} },\n});\n`;

const allCategories =
  "correctness: 'error', perf: 'error', restriction: 'error', suspicious: 'error', pedantic: 'error', style: 'error'";

describe('oxlint doctor checks', () => {
  it.effect(
    'oxlint-config-ts: .oxlintrc.json anywhere fails with the fix',
    () =>
      Effect.gen(function* () {
        const found = yield* failures(oxlintConfigFormat, {
          '.oxlintrc.json': '{}',
          'apps/a/.oxlintrc.json': '{}',
        });

        assert.deepStrictEqual(
          Array.map(found, (f) => [f.path, f.fix]),
          [
            [
              '.oxlintrc.json',
              'move it to oxlint.config.ts on shoemaker-oxlint-config',
            ],
            [
              'apps/a/.oxlintrc.json',
              'move it to oxlint.config.ts on shoemaker-oxlint-config',
            ],
          ],
        );

        const sharedFormatFailures = yield* failures(oxlintConfigFormat, {
          'oxlint.config.ts': shared,
        });

        assert.lengthOf(sharedFormatFailures, 0);
        const missingFormatFailures = yield* failures(oxlintConfigFormat, {});
        assert.lengthOf(missingFormatFailures, 1);
      }),
  );

  it.effect(
    'oxlint-shared-config: shared passes; hand-rolled needs categories and options',
    () =>
      Effect.gen(function* () {
        const sharedConfigFailures = yield* failures(oxlintSharedConfig, {
          'oxlint.config.ts': shared,
        });

        assert.lengthOf(sharedConfigFailures, 0);

        const partial = yield* failures(oxlintSharedConfig, {
          'oxlint.config.ts': handRolled(
            "correctness: 'error', style: 'warn'",
            'typeAware: true',
          ),
        });

        assert.include(
          partial[0]?.message ?? '',
          'perf, restriction, suspicious, pedantic, style',
        );
        assert.include(partial[1]?.message ?? '', 'typeCheck');
        assert.include(partial[1]?.fix ?? '', 'typeCheck: true');

        const complete = yield* failures(oxlintSharedConfig, {
          'oxlint.config.ts': handRolled(
            allCategories,
            'typeAware: true, typeCheck: true',
          ),
        });

        assert.lengthOf(complete, 1);
        assert.include(complete[0]?.message ?? '', 'hand-rolled');
      }),
  );

  it.effect(
    'oxlint-no-warn: finds warn in rc rules, overrides and TS configs',
    () =>
      Effect.gen(function* () {
        const rc = yield* jsonFiles({
          '.oxlintrc.json': {
            rules: { a: 'warn', b: ['warn', {}], c: 'error' },
            overrides: [{ rules: { d: 1 } }],
          },
        });

        const found = yield* failures(oxlintNoWarn, {
          ...rc,
          'oxlint.config.ts':
            "export default {\n  rules: {\n    // 'warn' in a comment is fine\n    eqeqeq: 'warn',\n  },\n};\n",
        });

        assert.include(found[0]?.message ?? '', 'a, b, d');
        assert.include(found[1]?.message ?? '', 'line 4');

        const sharedNoWarnFailures = yield* failures(oxlintNoWarn, {
          'oxlint.config.ts': shared,
        });

        assert.lengthOf(sharedNoWarnFailures, 0);
      }),
  );

  it.effect(
    'oxlint-unused-directives: options or shared config, not CLI flags',
    () =>
      Effect.gen(function* () {
        const sharedUnusedFailures = yield* failures(oxlintUnusedDirectives, {
          'oxlint.config.ts': shared,
        });

        assert.lengthOf(sharedUnusedFailures, 0);

        const handRolledUnusedFailures = yield* failures(
          oxlintUnusedDirectives,
          {
            'oxlint.config.ts': handRolled(
              '',
              "reportUnusedDisableDirectives: 'error'",
            ),
          },
        );

        assert.lengthOf(handRolledUnusedFailures, 0);

        const manifest = yield* jsonFiles({
          'package.json': {
            scripts: {
              'oxlint:check':
                'oxlint --report-unused-disable-directives-severity=error .',
            },
          },
        });

        const viaCli = yield* failures(oxlintUnusedDirectives, {
          'oxlint.config.ts': handRolled('', ''),
          ...manifest,
        });

        assert.include(viaCli[0]?.message ?? '', 'CLI flag');
      }),
  );

  it.effect('oxlint-cli-flags: type-aware flags in scripts', () =>
    Effect.gen(function* () {
      const manifest = yield* jsonFiles({
        'package.json': {
          scripts: {
            'oxlint:check':
              'oxlint -c oxlint.config.ts --type-aware --type-check .',
            other: 'oxlint-tsgolint --type-aware',
          },
        },
      });

      const files = { ...manifest, 'oxlint.config.ts': shared };
      const found = yield* failures(oxlintCliFlags, files);
      assert.lengthOf(found, 1);
      assert.include(found[0]?.message ?? '', 'package.json#oxlint:check');
      assert.include(found[0]?.fix ?? '', 'oxlint.config.ts options');
    }),
  );

  it.effect('oxfmt-config-ts and oxfmt-sort-imports', () =>
    Effect.gen(function* () {
      const rc = yield* failures(oxfmtConfigFormat, {
        '.oxfmtrc.jsonc': '{}',
        'apps/web/.oxfmtrc.json': '{}',
      });

      assert.include(rc[0]?.fix ?? '', 'oxfmt.config.ts');
      assert.isDefined(rc[1]?.fix);

      const jsoncSortImportsFailures = yield* failures(oxfmtSortImports, {
        '.oxfmtrc.jsonc': '{ "experimentalSortImports": {} }',
      });

      assert.lengthOf(jsoncSortImportsFailures, 0);

      const unsortedImportsFailures = yield* failures(oxfmtSortImports, {
        '.oxfmtrc.jsonc': '{ "singleQuote": true }',
      });

      assert.lengthOf(unsortedImportsFailures, 1);

      const tsSortImportsFailures = yield* failures(oxfmtSortImports, {
        'oxfmt.config.ts': 'export default { sortImports: true };',
      });

      assert.lengthOf(tsSortImportsFailures, 0);

      const commentedSortImportsFailures = yield* failures(oxfmtSortImports, {
        'oxfmt.config.ts': '// sortImports: true\nexport default {};',
      });

      assert.lengthOf(commentedSortImportsFailures, 1);
    }),
  );

  it.effect('retired-plugins: rule ids and plugin sources', () =>
    Effect.gen(function* () {
      const found = yield* failures(retiredPlugins, {
        'oxlint.config.ts':
          "export default { rules: { 'unknown-cast/require-comment': 'error', 'prefer-effect/no-node-fs': 'error' } };",
        'packages/oxlint-plugins/src/require-unknown-cast-comment.ts': '',
      });

      assert.include(
        found[0]?.message ?? '',
        'unknown-cast/require-comment, prefer-effect/no-node-fs',
      );
      assert.include(
        found[1]?.message ?? '',
        'require-unknown-cast-comment.ts',
      );
    }),
  );
});
