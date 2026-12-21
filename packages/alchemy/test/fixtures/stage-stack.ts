import * as Infisical from '@alchemy.run/infisical';
import * as Alchemy from 'alchemy';
import * as Secrets from 'alchemy/Secrets';
import * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { Secret } from '../../secrets/src/index.ts';

// Counts evaluations of this module and loads per stage, so tests can prove
// each happens once.
// SAFETY: this module owns the counters and is the only writer; the test reads them back with the same types
const counters = globalThis as {
  stageStackEvaluations?: number;
  stageStackLoads?: Record<string, number>;
};

counters.stageStackEvaluations = (counters.stageStackEvaluations ?? 0) + 1;

export const stageLoads = (stage: string) =>
  // SAFETY: the counters this module sets on globalThis, read back with the type they were written with
  (globalThis as { stageStackLoads?: Record<string, number> })
    .stageStackLoads?.[stage] ?? 0;

export class FixtureGuardError extends Schema.TaggedError<
  FixtureGuardError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/test/fixtures/stage-stack/FixtureGuardError', {
  message: Schema.String,
}) {}

export const DatabaseUrl = Secret.string('DATABASE_URL', {
  description: 'Postgres connection',
  schema: Schema.URLFromString,
});

export const SigningKey = Secret.redacted('SIGNING_KEY', {
  description: 'Release signing key',
  stages: ['prod'],
});

export const PackageToken = Secret.redacted('PACKAGE_TOKEN', {
  description: 'Package registry token',
});

export const Webhook = Secret.optional(
  Secret.redacted('WEBHOOK_URL', { description: 'Build notices' }),
);

// The project the Infisical stage reads, as a UUID so no slug lookup runs.
export const INFISICAL_FIXTURE_PROJECT = '6f1d3a52-8c4e-4b8a-9f0e-2d7c5b1a9e43';

const values = (env: Readonly<Record<string, string>>) =>
  ConfigProvider.layerAdd(
    Effect.succeed(ConfigProvider.fromEnv({ env, preserveEmptyStrings: true })),
    { asPrimary: true },
  );

const byStage = {
  prod: {
    API_URL: 'https://prod.example',
    DATABASE_URL: 'postgres://db.example/prod',
    SIGNING_KEY: 'prod-signing-key-123456',
    PACKAGE_TOKEN: 'prod-package-token-abcdef',
  },
  staging: {
    DATABASE_URL: 'postgres://db.example/staging',
  },
  dev: {
    SIGNING_KEY: '',
    DATABASE_URL: 'not a url MARKER-dev-url',
  },
};

// Passes the configuration through, counting loads. `broken` always fails,
// `flaky` fails once and `hang` never answers.
const guard = ConfigProvider.layer(
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    counters.stageStackLoads ??= {};
    const loads = counters.stageStackLoads;
    loads[stage] = (loads[stage] ?? 0) + 1;

    if (stage === 'hang') return yield* Effect.never;

    // Fails its first load only, so a retry can succeed.
    if (stage === 'flaky' && loads[stage] === 1) {
      return yield* FixtureGuardError.make({ message: 'Flaky first load' });
    }

    if (stage === 'broken') {
      return yield* FixtureGuardError.make({
        message: 'Fixture guard rejected this stage',
      });
    }

    return yield* ConfigProvider.ConfigProvider;
  }),
);

// Reads what earlier entries assembled, and the profile it was built under.
const derived = ConfigProvider.layerAdd(
  Effect.gen(function* () {
    const shared = yield* Config.String('SHARED_ONLY');
    const profile = yield* Config.option(Config.String('ALCHEMY_PROFILE'));

    return ConfigProvider.fromEnv({
      env: {
        DERIVED: `${shared}-derived`,
        SEEN_PROFILE: Option.getOrElse(profile, () => 'none'),
      },
    });
  }),
  { asPrimary: true },
);

export default Alchemy.Stack(
  'stage-app',
  {
    providers: Layer.effectDiscard(
      Effect.die(new Error('providers layer must not be built')),
    ),
    // SAFETY: the layer only dies and is never built: the runner reads `secrets` without building state
    state: Layer.effectDiscard(
      Effect.die(new Error('state layer must not be built')),
    ) as never,
    secrets: ({ stage }) =>
      stage === 'infisical'
        ? [
            Infisical.Secrets({
              project: INFISICAL_FIXTURE_PROJECT,
              environment: 'prod',
            }),
            Secrets.ProcessEnv(),
          ]
        : [
            guard,
            values({
              API_URL: 'https://shared.example',
              SHARED_ONLY: 'shared-value',
            }),
            values(
              byStage[stage === 'prod' || stage === 'staging' ? stage : 'dev'],
            ),
            derived,
            Secrets.ProcessEnv(),
          ],
  },
  Effect.succeed({}),
);
