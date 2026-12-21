import { BunServices } from '@effect/platform-bun';
import { assert, describe, it } from '@effect/vitest';
import {
  ProfileStoreLive,
  SuppressMissingProviderConfig,
} from 'alchemy/Auth/Profile';
import {
  Array,
  Cause,
  Effect,
  Exit,
  FileSystem,
  Layer,
  Path,
  Predicate,
  Schema,
} from 'effect';
import { SecureRandom } from 'effect/crypto';

import { guardSource } from '../../../src/generators/infra/infisical.ts';

// The generated guard, run for real: written next to this package (so its
// `alchemy` and `effect` imports resolve) and imported, against a temporary
// ALCHEMY_HOME holding the profile under test.

const GuardModule = Schema.Struct({ infisicalGuard: Schema.Unknown });
const Json = Schema.fromJsonString(Schema.Unknown);

const DOMAIN = 'https://secrets.example.test';
const OTHER = 'https://other.example.test';

const VARIABLES = [
  'ALCHEMY_HOME',
  'ALCHEMY_PROFILE',
  'CI',
  'INFISICAL_DOMAIN',
  'INFISICAL_API_URL',
  'INFISICAL_TOKEN',
  'INFISICAL_IDENTITY_ID',
] as const;

interface Situation {
  readonly env: Partial<Record<(typeof VARIABLES)[number], string>>;
  // The profile's Infisical entry; undefined for none at all.
  readonly profile?: Readonly<Record<string, string>>;
  readonly discovery?: boolean;
}

// The guard reads the shell, and alchemy's profile store reads ALCHEMY_HOME
// from it too, so each situation sets process.env and restores it after.
const withEnv = (env: Situation['env']) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const saved = Array.map(
        VARIABLES,
        (name) => [name, process.env[name]] as const,
      );

      for (const name of VARIABLES) Reflect.deleteProperty(process.env, name);
      Object.assign(process.env, env);

      return saved;
    }),
    (saved) =>
      Effect.sync(() => {
        for (const [name, value] of saved) {
          if (value === undefined) Reflect.deleteProperty(process.env, name);
          else process.env[name] = value;
        }
      }),
  );

const runGuard = ({ env, profile, discovery = false }: Situation) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const dir = yield* fs.makeTempDirectoryScoped({
      directory: path.resolve(import.meta.dirname, '../..'),
    });

    const home = path.join(dir, 'alchemy-home');

    if (profile !== undefined) {
      const profileDir = path.join(home, 'profiles', 'default');
      yield* fs.makeDirectory(profileDir, { recursive: true });

      const document = yield* Schema.encodeEffect(Json)({
        format: 'alchemy.profile/v1',
        provider: 'Infisical',
        metadata: {},
        values: profile,
      });

      yield* fs.writeFileString(
        path.join(profileDir, 'infisical.json'),
        document,
      );
    }

    const modulePath = path.join(dir, 'infisical-guard.ts');
    yield* fs.writeFileString(modulePath, guardSource('probe'));

    const module = yield* Effect.promise(
      // A module namespace, which GuardModule decodes below.
      (): Promise<object> => import(modulePath),
    );

    const { infisicalGuard } =
      yield* Schema.decodeUnknownEffect(GuardModule)(module);

    yield* withEnv({ ...env, ALCHEMY_HOME: home });

    // SAFETY: the module is infisical-guard.ts as the generator writes it, whose
    // `infisicalGuard` is a ConfigProvider layer with no requirements.
    const guard = (infisicalGuard as Layer.Layer<never>).pipe(
      Layer.provide(
        ProfileStoreLive.pipe(Layer.provide(SecureRandom.layerWebCrypto)),
      ),
    );

    return yield* guard.pipe(
      Layer.build,
      Effect.provideService(SuppressMissingProviderConfig, discovery),
      Effect.exit,
    );
  }).pipe(Effect.scoped, Effect.provide(BunServices.layer));

// true when the guard passes, false when it refuses the login; any other
// failure fails the test.
const passes = (situation: Situation) =>
  Effect.map(runGuard(situation), (exit) => {
    if (Exit.isSuccess(exit)) return true;
    const error = Cause.squash(exit.cause);
    assert.isTrue(
      Predicate.isTagged(
        error,
        'probe/infra/infisical-guard/InfisicalHostMismatch',
      ),
      String(error),
    );

    return false;
  });

const universal = (apiBaseUrl?: string) => {
  const login = {
    method: 'universal-auth',
    clientId: 'id',
    clientSecret: 'secret',
  };

  return apiBaseUrl === undefined ? login : { ...login, apiBaseUrl };
};

describe('the generated Infisical guard', () => {
  it.effect('passes a profile on INFISICAL_DOMAIN', () =>
    Effect.gen(function* () {
      const passed = yield* passes({
        env: { INFISICAL_DOMAIN: DOMAIN },
        profile: universal(`${DOMAIN}/`),
      });

      assert.isTrue(passed);
    }),
  );

  it.effect("refuses a profile left on Infisical's cloud or another host", () =>
    Effect.gen(function* () {
      const cloud = yield* passes({
        env: { INFISICAL_DOMAIN: DOMAIN },
        profile: universal(),
      });

      const other = yield* passes({
        env: { INFISICAL_DOMAIN: DOMAIN },
        profile: universal(OTHER),
      });

      assert.isFalse(cloud);
      assert.isFalse(other);
    }),
  );

  it.effect('refuses a workstation without INFISICAL_DOMAIN', () =>
    Effect.gen(function* () {
      const passed = yield* passes({ env: {}, profile: universal(DOMAIN) });
      assert.isFalse(passed);
    }),
  );

  it.effect('leaves a missing Infisical login to alchemy', () =>
    Effect.gen(function* () {
      const passed = yield* passes({ env: { INFISICAL_DOMAIN: DOMAIN } });
      assert.isTrue(passed);
    }),
  );

  it.effect(
    'checks INFISICAL_API_URL when alchemy logs in from the environment',
    () =>
      Effect.gen(function* () {
        const ci = yield* passes({
          env: {
            CI: 'true',
            INFISICAL_API_URL: DOMAIN,
            INFISICAL_IDENTITY_ID: 'i',
          },
        });

        const ciWithoutUrl = yield* passes({
          env: { CI: 'true', INFISICAL_IDENTITY_ID: 'i' },
        });

        const tokenElsewhere = yield* passes({
          env: {
            INFISICAL_DOMAIN: DOMAIN,
            INFISICAL_TOKEN: 't',
            INFISICAL_API_URL: OTHER,
          },
        });

        assert.isTrue(ci);
        assert.isFalse(ciWithoutUrl);
        assert.isFalse(tokenElsewhere);
      }),
  );

  it.effect('stands aside while alchemy discovers providers offline', () =>
    Effect.gen(function* () {
      const passed = yield* passes({
        env: {},
        profile: universal(),
        discovery: true,
      });

      assert.isTrue(passed);
    }),
  );
});
