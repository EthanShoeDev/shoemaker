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

  it.each([
    ['ci.repository', { ci: { repository: 'acme/phone' } }, 'acme/phone'],
    ['the default owner', {}, 'EthanShoeDev/sample'],
  ] as const)('names the GitHub repository from %s', (_, infra, repository) => {
    const { json, text } = render(
      sampleConfig({
        apps: [
          {
            name: 'mobile',
            kind: 'expo',
            androidRelease: { package: 'dev.example.app' },
          },
        ],
        ci: 'github',
        features: { changesets: true, agents: true, vscode: true },
        infra: {
          kind: 'alchemy',
          deploy: 'cloudflare',
          state: 'cloudflare',
          ...infra,
        },
      }),
    );

    assert.deepStrictEqual(json('.changeset/config.json').changelog, [
      '@changesets/changelog-github',
      { repo: repository },
    ]);
    assert.include(
      text('apps/mobile/README.md'),
      `https://github.com/${repository}`,
    );
  });
});
