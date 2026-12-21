import { assert, describe, it } from '@effect/vitest';
import { Effect, Exit, Option, String } from 'effect';

import {
  type Lock,
  parseLock,
  readLock,
  renderLock,
} from '../../src/engine/lock.ts';
import { makeMemoryRepo } from '../../src/engine/repo-memory.ts';

describe('lock', () => {
  const lock: Lock = {
    cliVersion: '0.1.0',
    files: {
      'b.json': { sha256: 'bb', strategy: 'json-merge', owned: ['/name'] },
      'a.ts': { sha256: 'aa', strategy: 'owned' },
    },
  };

  it.effect('round-trips through render and parse', () =>
    Effect.gen(function* () {
      const text = yield* renderLock(lock);
      const parsedLock = yield* parseLock(text);
      assert.deepStrictEqual(parsedLock, lock);
      // Paths are sorted so the lock diffs cleanly.
      assert.isBelow(
        Option.getOrElse(String.indexOf('a.ts')(text), () => -1),
        Option.getOrElse(String.indexOf('b.json')(text), () => -1),
      );
    }),
  );

  it.effect(
    'records app kinds sorted by name, and reads locks without them',
    () =>
      Effect.gen(function* () {
        const text = yield* renderLock({
          ...lock,
          apps: { site: 'effect-ui', api: 'effect-api' },
        });

        const parsed = yield* parseLock(text);
        assert.deepStrictEqual(parsed.apps, {
          api: 'effect-api',
          site: 'effect-ui',
        });
        assert.isBelow(
          Option.getOrElse(String.indexOf('"api"')(text), () => -1),
          Option.getOrElse(String.indexOf('"site"')(text), () => -1),
        );
        const bare = yield* renderLock(lock);
        const old = yield* parseLock(bare);
        assert.isUndefined(old.apps);
      }),
  );

  it.effect('accepts JSONC comments and trailing commas', () =>
    Effect.gen(function* () {
      const parsed = yield* parseLock(
        '// header\n{ "cliVersion": "1", "files": {}, }',
      );

      assert.strictEqual(parsed.cliVersion, '1');
    }),
  );

  it.effect('fails on an invalid lock', () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(parseLock('{ "cliVersion": 1 }'));
      assert.isTrue(Exit.isFailure(exit));
    }),
  );

  it.effect('reads a missing lock as undefined', () =>
    Effect.gen(function* () {
      const missingLock = yield* readLock(makeMemoryRepo({}));
      assert.strictEqual(missingLock, undefined);
    }),
  );
});
