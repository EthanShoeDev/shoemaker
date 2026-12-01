import { assert, describe, it } from '@effect/vitest';
import { Array as Arr, Effect } from 'effect';

import {
  effectUiMetro,
  effectUiServerEntry,
} from '../../src/doctor/effect-ui.ts';
import { failures, jsonFiles, runCheck } from './helpers.ts';

const ssrConfig = {
  'apps/site/vite.config.ts':
    "import { plugin as htmlServer } from '@effect/ui/html/HtmlServerVite';\nhtmlServer({ entry: '/src/entry.server.ts' });\n",
};

describe('effect-ui-server-entry doctor check', () => {
  it.effect('passes a server-rendered app with its server entry', () =>
    Effect.gen(function* () {
      const findings = yield* runCheck(effectUiServerEntry, {
        ...ssrConfig,
        'apps/site/src/entry.server.ts': 'export {};\n',
      });
      assert.deepStrictEqual(
        Arr.map(findings, (f) => f.ok),
        [true],
      );
    }),
  );

  it.effect('fails without the server entry, offering both fixes', () =>
    Effect.gen(function* () {
      const found = yield* failures(effectUiServerEntry, ssrConfig);
      assert.deepStrictEqual(
        Arr.map(found, (f) => f.path),
        ['apps/site'],
      );
      assert.include(found[0]?.fix, "rendering: 'spa'");
      assert.include(found[0]?.fix, 'src/entry.server.ts');
    }),
  );

  it.effect('leaves Foldkit apps and SPAs alone', () =>
    Effect.gen(function* () {
      const findings = yield* runCheck(effectUiServerEntry, {
        'apps/site/vite.config.ts':
          "import { foldkit } from '@foldkit/vite-plugin';\nfoldkit({ ssr: { serverEntry: '/src/entry.server.ts' } });\n",
        'apps/app/vite.config.ts':
          "import { DevToolsVite } from '@effect/ui-devtools/node';\nDevToolsVite.plugin();\n",
      });
      assert.deepStrictEqual(findings, []);
    }),
  );
});

const workspace = (app: Readonly<Record<string, unknown>>) =>
  jsonFiles({
    'package.json': { name: 'sample', workspaces: ['apps/*'] },
    'apps/mobile/package.json': { name: '@sample/mobile', ...app },
  });

const wrapped =
  "import { NativeMetro } from '@effect/ui-native/node';\nimport { getDefaultConfig } from 'expo/metro-config';\n\nexport default NativeMetro.withEffectUi(getDefaultConfig(__dirname));\n";
const plain =
  "import { getDefaultConfig } from 'expo/metro-config';\n\nexport default getDefaultConfig(__dirname);\n";

describe('effect-ui-metro doctor check', () => {
  const native = workspace({
    dependencies: { '@effect/ui-native': 'catalog:', expo: 'catalog:' },
  });

  it.effect('passes a wrapped Metro config', () =>
    Effect.gen(function* () {
      const findings = yield* runCheck(effectUiMetro, {
        ...(yield* native),
        'apps/mobile/metro.config.ts': wrapped,
      });
      assert.deepStrictEqual(
        Arr.map(findings, (f) => f.ok),
        [true],
      );
    }),
  );

  it.effect("fails Expo's config unwrapped, naming the wrapper", () =>
    Effect.gen(function* () {
      const found = yield* failures(effectUiMetro, {
        ...(yield* native),
        'apps/mobile/metro.config.ts': plain,
      });
      assert.deepStrictEqual(
        Arr.map(found, (f) => f.path),
        ['apps/mobile/metro.config.ts'],
      );
      assert.include(found[0]?.message, 'pre-bundle');
      assert.include(found[0]?.fix, 'NativeMetro.withEffectUi');
    }),
  );

  it.effect('leaves a plain Expo app alone', () =>
    Effect.gen(function* () {
      const findings = yield* runCheck(effectUiMetro, {
        ...(yield* workspace({ dependencies: { expo: 'catalog:' } })),
        'apps/mobile/metro.config.ts': plain,
      });
      assert.deepStrictEqual(findings, []);
    }),
  );
});
