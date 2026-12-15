import { assert, describe, it } from '@effect/vitest';
import { Record } from 'effect';

import type { ShoemakerConfig } from '../../../src/config/schema.ts';
import { record } from '../files.ts';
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
  const { byPath, text, json } = render(adopted);
  const root = json('package.json');
  const scripts = record(root.scripts);
  const catalog = record(record(root.workspaces).catalog);
  const tasks = record(json('turbo.jsonc').tasks);
  const agents = text('AGENTS.md');

  describe("testRunner: 'bun'", () => {
    it('tests on bun test, with no vitest anywhere', () => {
      assert.strictEqual(scripts.test, 'bun test packages');
      assert.deepStrictEqual(record(tasks.test).command, [
        'bun',
        'test',
        '--pass-with-no-tests',
      ]);
      assert.isFalse(byPath.has('vitest.config.ts'));
      assert.isFalse(byPath.has('packages/core/vitest.config.ts'));
      for (const name of ['vitest', 'vite', '@effect/vitest'])
        assert.notProperty(catalog, name);
      const core = json('packages/core/package.json');
      assert.notProperty(record(core.devDependencies), 'vitest');
      assert.property(record(core.devDependencies), 'bun-types');
    });

    it('seeds a bun:test starter test', () => {
      assert.include(
        text('packages/core/test/index.test.ts'),
        "from 'bun:test'",
      );
    });

    it('tells agents and editors so', () => {
      assert.include(agents, "Tests run on Bun's built-in runner");
      assert.include(agents, 'Tests use `bun:test`: a test returns its Effect');
      assert.notInclude(agents, 'Do not use `bun test`');
      assert.notInclude(
        record(json('.vscode/extensions.json'))
          .recommendations as Array<string>,
        'vitest.explorer',
      );
    });
  });

  it('runs its own checks in the lint aggregates, cached by their inputs', () => {
    const check = record(tasks['//#lint:check:root']).dependsOn;
    const fix = record(tasks['//#lint:root']).dependsOn;
    assert.includeMembers(check as Array<string>, [
      '//#nix:deadnix:check',
      '//#node:check',
    ]);
    assert.includeMembers(fix as Array<string>, [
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
    assert.include(
      record(json('.jscpd.json')).ignore as Array<string>,
      '**/nix/**',
    );
  });

  it('pins a package where the config says', () => {
    assert.strictEqual(
      catalog['shoemaker-alchemy'],
      'https://example.com/shoemaker-alchemy/abc',
    );
  });

  it('writes no infra:* scripts, and lets agents run Alchemy short of a destroy', () => {
    for (const name of Record.keys(scripts)) assert.notMatch(name, /^infra:/u);
    assert.include(agents, 'Run Alchemy (`alchemy dev`, `plan` and `deploy`');
    assert.include(agents, 'Never run\n  `alchemy destroy`');
    assert.include(agents, 'Never wrap Alchemy in');
  });
});

describe('a repo on the defaults', () => {
  const { text, json } = render(preset('minimal'));

  it('keeps vitest, the infra:* scripts and asking before Alchemy runs', () => {
    const scripts = record(json('package.json').scripts);
    assert.strictEqual(scripts.test, 'vitest run');
    assert.property(scripts, 'infra:plan');
    assert.include(text('AGENTS.md'), 'Do not use `bun test`');
    assert.include(text('AGENTS.md'), 'Never run `infra:dev`');
  });
});
