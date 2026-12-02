import { assert, describe, it } from '@effect/vitest';

import { normalizer } from '../../scripts/sentry/normalize.ts';

describe('the recording normalizer', () => {
  it('writes a time on a whole second like any other', () => {
    const normalize = normalizer();
    assert.strictEqual(
      normalize('{"start_timestamp":1764636789,"timestamp":1764636789.123}'),
      '{"start_timestamp":1700000000.5,"timestamp":1700000000.5}',
    );
  });
});
