import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import { Array, Effect } from 'effect';

import { defaultConfig } from '../../src/config/schema.ts';
import { ownCheckFindings } from '../../src/doctor/own-checks.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';
import { jsonFiles } from './helpers.ts';

const config = {
  ...defaultConfig('demo'),
  checks: [
    { check: 'nix:deadnix:check', fix: 'nix:deadnix:fix' },
    { check: 'node:check' },
  ],
};

describe('own-checks', () => {
  it.effect('fails each check the root package.json has no script for', () =>
    Effect.gen(function* () {
      const files = yield* jsonFiles({
        'package.json': {
          name: 'demo',
          scripts: { 'nix:deadnix:check': 'deadnix --fail .' },
        },
      });

      const findings = yield* ownCheckFindings(makeMemoryRepo(files), config);
      assert.deepStrictEqual(
        Array.map(
          Array.filter(findings, (f) => !f.ok),
          (f) => f.message,
        ),
        [
          'nix:deadnix:fix is in checks but not a root script',
          'node:check is in checks but not a root script',
        ],
      );
    }).pipe(Effect.provide(BunServices.layer)),
  );

  it.effect('says nothing for a config without checks', () =>
    Effect.gen(function* () {
      const findings = yield* ownCheckFindings(
        makeMemoryRepo({}),
        defaultConfig('demo'),
      );

      assert.lengthOf(findings, 0);
    }).pipe(Effect.provide(BunServices.layer)),
  );
});
