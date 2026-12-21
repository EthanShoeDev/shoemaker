import * as Alchemy from 'alchemy';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Rec from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';

import { Secret } from '../../secrets/src/index.ts';

// Counts evaluations of this module, so a test can prove the runner imports
// the entrypoint once.
// SAFETY: this module owns the counter and is the only writer; the test reads it back with the same type
const counter = globalThis as { definitionsStackEvaluations?: number };

counter.definitionsStackEvaluations =
  (counter.definitionsStackEvaluations ?? 0) + 1;

export const SentryToken = Secret.redacted('SENTRY_AUTH_TOKEN', {
  description: 'Sentry MCP and symbol upload',
});

export const MacSigningP12 = Secret.redacted('MAC_SIGNING_P12_BASE64', {
  description: 'Developer ID certificate, base64 .p12',
  stages: ['prod'],
});

export const DatabaseUrl = Secret.string('DATABASE_URL', {
  description: 'Postgres connection',
  schema: Schema.URLFromString,
});

export const BoardToken = Secret.redacted('BOARD_TOKEN', {
  description: 'Agent board token',
  filledBy: 'stack',
});

export const BuildWebhook = Secret.optional(
  Secret.redacted('DISCORD_WEBHOOK_URL', { description: 'Build notices' }),
);

// The fake backend per environment. `prod` lacks the certificate; `dev`
// holds an empty token and an invalid URL.
const backend: Record<'prod' | 'dev', Readonly<Record<string, string>>> = {
  prod: {
    SENTRY_AUTH_TOKEN: 'prod-sentry-token-123456',
    DATABASE_URL: 'postgres://db.example/prod',
    BOARD_TOKEN: 'prod-board-token-abcdef',
    CLOUDFLARE_API_TOKEN: 'ci-only-token-zyxwvu',
  },
  dev: {
    SENTRY_AUTH_TOKEN: '',
    DATABASE_URL: 'not a url MARKER-dev-url',
  },
};

const environmentOf = (stage: string) => (stage === 'prod' ? 'prod' : 'dev');

export interface FakeWrite {
  readonly name: string;
  readonly value: string;
  readonly comment: string;
  readonly environment: string;
}

/** Writes `set` made, kept on `globalThis` so the test sees the runner's module instance. */
export const fakeWrites = (): Array<FakeWrite> => {
  // SAFETY: this module owns the holder and is the only writer; fakeWrites reads it back with the same type
  const holder = globalThis as { definitionsStackWrites?: Array<FakeWrite> };
  holder.definitionsStackWrites ??= [];

  return holder.definitionsStackWrites;
};

const store: Secret.Store = {
  target: (stage) =>
    Effect.succeed(`project fixture environment ${environmentOf(stage)}`),
  exists: (name, stage) =>
    Effect.succeed(Rec.has(backend[environmentOf(stage)], name)),
  write: ({ name, value, comment, stage }) =>
    Effect.sync(() => {
      fakeWrites().push({
        name,
        value: Redacted.value(value),
        comment,
        environment: environmentOf(stage),
      });
    }),
};

export const secretDefinitions = Secret.all(
  [{ SentryToken, MacSigningP12, DatabaseUrl, BoardToken, BuildWebhook }],
  { store },
);

export default Alchemy.Stack(
  'definitions-app',
  {
    providers: Layer.effectDiscard(
      Effect.die(new Error('providers layer must not be built')),
    ),
    // SAFETY: the layer only dies and is never built: the runner reads `secrets` without building state
    state: Layer.effectDiscard(
      Effect.die(new Error('state layer must not be built')),
    ) as never,
    secrets: ({ stage }) => [
      ConfigProvider.layer(ConfigProvider.ConfigProvider),
      ConfigProvider.layerAdd(
        Effect.succeed(
          ConfigProvider.fromEnv({
            env: backend[environmentOf(stage)],
            preserveEmptyStrings: true,
          }),
        ),
        { asPrimary: true },
      ),
    ],
  },
  Effect.succeed({}),
);
