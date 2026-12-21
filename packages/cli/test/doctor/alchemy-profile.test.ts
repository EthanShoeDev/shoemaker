import { assert, describe, it } from '@effect/vitest';
import { Array, Effect, String } from 'effect';

import { alchemyProfile } from '../../src/doctor/alchemy-profile.ts';
import { profileSource } from '../../src/generators/infra/profile.ts';
import { failures, runCheck } from './helpers.ts';

const CONFIG = "export default defineConfig({ infra: { kind: 'alchemy' } });\n";

const GUARDED =
  "import { refuseOtherProfiles } from './infra/profile.ts';\n\nEffect.runSync(refuseOtherProfiles);\n";

describe('alchemy-profile doctor check', () => {
  it.effect('passes a named profile both stacks enforce', () =>
    Effect.gen(function* () {
      const found = yield* failures(alchemyProfile, {
        'shoemaker.config.ts': CONFIG,
        'alchemy.run.ts': GUARDED,
        'infra/github.run.ts': String.replace(
          './infra/profile.ts',
          './profile.ts',
        )(GUARDED),
        'infra/profile.ts': profileSource('probe', 'personal'),
      });

      assert.lengthOf(found, 0);
    }),
  );

  it.effect('fails an unset profile and each stack without the guard', () =>
    Effect.gen(function* () {
      const found = yield* failures(alchemyProfile, {
        'shoemaker.config.ts': CONFIG,
        'alchemy.run.ts': '// from an older shoemaker\n',
        'infra/github.run.ts': '// from an older shoemaker\n',
        'infra/profile.ts': profileSource('probe', undefined),
      });

      assert.deepStrictEqual(
        Array.map(found, (f) => f.path),
        ['shoemaker.config.ts', 'alchemy.run.ts', 'infra/github.run.ts'],
      );
      assert.include(found[0]?.fix ?? '', 'set infra.profile');
      assert.include(found[1]?.fix ?? '', 'refuseOtherProfiles');
    }),
  );

  it.effect('fails a hand-written stack without the guard', () =>
    Effect.gen(function* () {
      const found = yield* failures(alchemyProfile, {
        'shoemaker.config.ts': CONFIG,
        'alchemy.run.ts': GUARDED,
        'infra/dns/zones.run.ts': '// no guard\n',
        'infra/stage.ts': '// shared code needs none\n',
        'infra/profile.ts': profileSource('probe', 'personal'),
      });

      assert.deepStrictEqual(
        Array.map(found, (f) => f.path),
        ['infra/dns/zones.run.ts'],
      );
    }),
  );

  it.effect('fails a repo synced before infra/profile.ts existed', () =>
    Effect.gen(function* () {
      const found = yield* failures(alchemyProfile, {
        'shoemaker.config.ts': CONFIG,
        'alchemy.run.ts': GUARDED,
      });

      assert.lengthOf(found, 1);
      assert.strictEqual(found[0]?.path, 'shoemaker.config.ts');
    }),
  );

  it.effect(
    'ignores a repo shoemaker does not manage, or without Alchemy',
    () =>
      Effect.gen(function* () {
        const unmanaged = yield* runCheck(alchemyProfile, {
          'alchemy.run.ts': '// by hand\n',
        });

        const noAlchemy = yield* runCheck(alchemyProfile, {
          'shoemaker.config.ts': CONFIG,
        });

        assert.lengthOf(unmanaged, 0);
        assert.lengthOf(noAlchemy, 0);
      }),
  );
});
