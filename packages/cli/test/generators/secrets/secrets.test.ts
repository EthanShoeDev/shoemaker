import { assert, describe, it } from '@effect/vitest';

import {
  defaultConfig,
  type ShoemakerConfig,
} from '../../../src/config/schema.ts';
import { withSecrets } from '../../../src/generators/shared.ts';
import { record } from '../files.ts';
import { preset, render } from '../root/fixtures.ts';

const infisicalConfig = (profile?: string): ShoemakerConfig => ({
  ...defaultConfig('demo'),
  secrets: 'infisical',
  infra:
    profile === undefined
      ? { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare' }
      : { kind: 'alchemy', deploy: 'cloudflare', state: 'cloudflare', profile },
});

describe('withSecrets', () => {
  it('wraps commands in alchemy-shell with optional profile, stage and root', () => {
    assert.strictEqual(
      withSecrets(infisicalConfig(), 'bun --watch src/bin.ts'),
      'alchemy-shell -- bun --watch src/bin.ts',
    );
    assert.strictEqual(
      withSecrets(infisicalConfig('work'), 'bun --watch src/bin.ts', {
        root: '../..',
      }),
      'alchemy-shell --profile work -c ../../alchemy.run.ts -- bun --watch src/bin.ts',
    );
    assert.strictEqual(
      withSecrets(infisicalConfig(), 'bun run --cwd apps/mobile build:apk', {
        stage: 'prod',
      }),
      'alchemy-shell --stage prod -- bun run --cwd apps/mobile build:apk',
    );
    assert.strictEqual(
      withSecrets(infisicalConfig('work'), 'psql', {
        stage: 'prod',
        root: '../..',
      }),
      'alchemy-shell --profile work --stage prod -c ../../alchemy.run.ts -- psql',
    );
  });

  it('leaves commands unwrapped when secrets is none', () => {
    assert.strictEqual(
      withSecrets(defaultConfig('demo'), 'bun --watch src/bin.ts', {
        stage: 'prod',
        root: '../..',
      }),
      'bun --watch src/bin.ts',
    );
  });
});

describe('generated repos with Alchemy-only secrets', () => {
  it('emit no retired varlock, secretspec or env-package files', () => {
    for (const name of ['minimal', 'web', 'full'] as const) {
      const { byPath, json, text } = render(preset(name));
      assert.isFalse(byPath.has('.env.schema'), name);
      assert.isFalse(byPath.has('secretspec.toml'), name);
      assert.isFalse(byPath.has('packages/env/package.json'), name);
      assert.notProperty(
        record(json('package.json').devDependencies),
        'varlock',
      );
      assert.notInclude(text('flake.nix'), 'secretspec');
    }
  });

  it('omits the secrets region from AGENTS.md when secrets is none', () => {
    const { text } = render({ ...preset('web'), secrets: 'none' });
    assert.notInclude(text('AGENTS.md'), '## Secrets');
  });
});
