import { assert, describe, it } from '@effect/vitest';
import { Effect } from 'effect';

import type { ShoemakerConfig } from '../../../src/config/schema.ts';
import { formatFiles } from '../../../src/engine/format.ts';
import { textOf } from '../files.ts';
import { render } from '../root/fixtures.ts';
import { sampleConfig } from './helpers.ts';

const only = (app: ShoemakerConfig['apps'][number]) =>
  sampleConfig({ apps: [app] });

describe('shared theme', () => {
  it.each([
    ['one web app', { name: 'web', kind: 'tanstack-start' }],
    ['one Expo app', { name: 'mobile', kind: 'expo' }],
  ] as const)('leaves %s without a theme package', (_name, app) => {
    const single = render(only(app));
    assert.isFalse(single.byPath.has('packages/theme/package.json'));

    const sheet =
      app.kind === 'expo'
        ? 'apps/mobile/global.css'
        : 'apps/web/src/styles.css';

    assert.notInclude(single.text(sheet), '@sample/theme');
  });
});

describe('Expo styling', () => {
  const { file } = render(only({ name: 'mobile', kind: 'expo' }));

  it.effect(
    'writes the Uniwind types unformatted, as Metro rewrites them',
    () =>
      Effect.gen(function* () {
        const types = file('apps/mobile/uniwind-types.d.ts');
        const [written] = yield* formatFiles([types]);
        assert.isDefined(written);
        assert.strictEqual(textOf(written), textOf(types));
        assert.include(
          textOf(types),
          "    themes: readonly ['light', 'dark']\n",
        );
      }),
  );
});
