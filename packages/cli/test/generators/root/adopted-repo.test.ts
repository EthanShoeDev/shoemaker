import { assert, describe, it } from '@effect/vitest';

import type { ShoemakerConfig } from '../../../src/config/schema.ts';
import { record, stringsOf } from '../files.ts';
import { preset, render } from './fixtures.ts';

// The options a repo adopted from elsewhere sets: one with tests already on
// Bun's runner, checks of its own, paths kept out of the linters, a preview
// pin, and Alchemy stages it names itself.
const adopted: ShoemakerConfig = {
  ...preset('minimal'),
  testRunner: 'bun',
  secrets: 'infisical',
  infra: {
    kind: 'alchemy',
    deploy: 'none',
    state: 'local',
    infisicalProject: 'adopted',
    scripts: false,
    agentsMayRun: true,
  },
  ignore: ['docs/**', 'nix/**'],
  checks: [
    {
      check: 'nix:deadnix:check',
      fix: 'nix:deadnix:fix',
      inputs: ['**/*.nix'],
    },
    { check: 'node:check' },
  ],
  versions: {
    'shoemaker-alchemy': 'https://example.com/shoemaker-alchemy/abc',
  },
};

describe('an adopted repo', () => {
  const { text, json } = render(adopted);
  const root = json('package.json');
  const scripts = record(root.scripts);
  const catalog = record(record(root.workspaces).catalog);
  const tasks = record(json('turbo.jsonc').tasks);

  it('runs its own checks in the lint aggregates, cached by their inputs', () => {
    const check = record(tasks['//#lint:check:root']).dependsOn;
    const fix = record(tasks['//#lint:root']).dependsOn;
    assert.includeMembers(stringsOf(check), [
      '//#nix:deadnix:check',
      '//#node:check',
    ]);
    assert.includeMembers(stringsOf(fix), [
      '//#nix:deadnix:fix',
      '//#node:check',
    ]);
    assert.deepStrictEqual(tasks['//#nix:deadnix:check'], {
      inputs: ['**/*.nix'],
    });
    assert.deepStrictEqual(tasks['//#nix:deadnix:fix'], { cache: false });
    assert.deepStrictEqual(tasks['//#node:check'], { cache: false });
    // The scripts are the repo's own.
    assert.notProperty(scripts, 'node:check');
  });

  it('keeps its ignored paths out of every linter and formatter', () => {
    for (const path of ['oxlint.config.ts', 'oxfmt.config.ts', 'knip.ts'])
      assert.include(text(path), "'nix/**'", path);
    assert.include(stringsOf(record(json('.jscpd.json')).ignore), '**/nix/**');
  });

  it('pins a package where the config says', () => {
    assert.strictEqual(
      catalog['shoemaker-alchemy'],
      'https://example.com/shoemaker-alchemy/abc',
    );
  });
});
