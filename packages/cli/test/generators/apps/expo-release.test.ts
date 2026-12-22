import { assert, describe, it } from '@effect/vitest';

import { render } from '../root/fixtures.ts';
import { sampleConfig } from './helpers.ts';

describe('expo androidRelease', () => {
  it('adds nothing when no app opts in', () => {
    const plain = render(
      sampleConfig({
        apps: [{ name: 'mobile', kind: 'expo' }],
        features: { changesets: true, agents: true, vscode: true },
      }),
    );

    assert.isFalse(plain.byPath.has('.github/workflows/release.yml'));
    assert.isUndefined(plain.json('.changeset/config.json').privatePackages);
  });
});
