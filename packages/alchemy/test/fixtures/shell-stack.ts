import * as Alchemy from 'alchemy';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

export class FixtureGuardError extends Schema.TaggedError<
  FixtureGuardError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/test/fixtures/shell-stack/FixtureGuardError', {
  message: Schema.String,
}) {}

const fakeProvider = ConfigProvider.layerAdd(
  Effect.map(Alchemy.Stage, (stage) => {
    const envName = stage === 'prod' ? 'prod' : 'dev';

    return ConfigProvider.fromEnv({
      env: {
        DATABASE_URL: `postgres://db.example/${envName}-super-secret`,
        API_KEY: `${envName}-secret-key-987654`,
        SHORT_FLAG: '3000',
      },
      preserveEmptyStrings: true,
    });
  }),
  { asPrimary: true },
);

const explodingProviders = Layer.effectDiscard(
  Effect.die(new Error('providers layer must not be built')),
);

const explodingState = Layer.effectDiscard(
  Effect.die(new Error('state layer must not be built')),
);

// The stage picks the source: a guard that rejects it, a backend that never
// answers, or the fake values.
const sourceFor = (stage: string) => {
  switch (stage) {
    case 'broken': {
      return ConfigProvider.layer(
        FixtureGuardError.make({
          message: 'Fixture guard rejected this stage',
        }),
      );
    }

    case 'hang': {
      return ConfigProvider.layerAdd(Effect.never, { asPrimary: true });
    }

    default: {
      return fakeProvider;
    }
  }
};

export default Alchemy.Stack(
  'fixture-app',
  {
    providers: explodingProviders,
    // SAFETY: the layer only dies and is never built: the shell reads `secrets` without building state
    state: explodingState as never,
    secrets: ({ stage }) => [
      ConfigProvider.layer(ConfigProvider.ConfigProvider),
      sourceFor(stage),
    ],
  },
  Effect.succeed({}),
);
