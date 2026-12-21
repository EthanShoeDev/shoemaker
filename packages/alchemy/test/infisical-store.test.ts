import { assert, describe, it } from '@effect/vitest';
import * as Alchemist from 'alchemy/Alchemist';
import * as Arr from 'effect/Array';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import { InfisicalStore } from '../infisical/src/index.ts';
import { secretsServices } from '../stack-secrets/src/load.ts';
import { bodyString, fakeApi, notFound, writes } from './fake-infisical.ts';

const PROJECT = '00000000-0000-4000-8000-000000000000';

class GuardRejected extends Schema.TaggedError<
  GuardRejected,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/test/infisical-store.test/GuardRejected', {
  message: Schema.String,
}) {}

interface Options {
  readonly existing?: ReadonlyArray<string>;
  readonly forbid?: boolean;
  readonly approval?: boolean;
}

// An Infisical holding shared secrets by environment and name.
const fakeInfisical = (options: Options = {}) => {
  const secrets = new Map<string, string>(
    Arr.map(options.existing ?? [], (key) => [key, 'old-value-123456']),
  );

  const item = (environment: string, name: string, comment: string) => ({
    id: `id-${name}`,
    _id: `id-${name}`,
    workspace: PROJECT,
    environment,
    version: 1,
    type: 'shared',
    secretKey: name,
    secretValue: '',
    secretComment: comment,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    secretValueHidden: true,
    secretPath: '/',
  });

  return fakeApi((request) =>
    Effect.sync(() => {
      const name = Str.replace('/api/v4/secrets/', '')(request.path);

      const environment =
        request.method === 'GET'
          ? (request.query.get('environment') ?? '')
          : bodyString(request, 'environment');

      const key = `${environment}/${name}`;

      if (options.forbid === true && request.method !== 'GET') {
        return Response.json(
          {
            statusCode: 403,
            message: 'You are not allowed to create secrets',
            error: 'Forbidden',
          },
          { status: 403 },
        );
      }

      if (request.method === 'GET') {
        return secrets.has(key)
          ? Response.json({ secret: item(environment, name, '') })
          : notFound(`Secret ${name} not found`);
      }

      if (options.approval === true) {
        return Response.json({
          approval: { id: 'approval-7', policyId: 'policy-1', slug: 'change' },
        });
      }

      secrets.set(key, bodyString(request, 'secretValue'));

      return Response.json({
        secret: item(environment, name, bodyString(request, 'secretComment')),
      });
    }),
  );
};

const storeFor = (
  api: ReturnType<typeof fakeInfisical>,
  guard?: Parameters<typeof InfisicalStore>[0]['guard'],
) => {
  const options = {
    target: (stage: string) => ({
      project: PROJECT,
      environment: stage === 'prod' ? 'prod' : 'dev',
    }),
    credentials: api.layer,
  };

  return guard === undefined
    ? InfisicalStore(options)
    : InfisicalStore({ ...options, guard });
};

// A store's requirements are the secrets services plus Alchemist's, which
// `Store<unknown>` can't name; the shell provides them the same way.
const provided = <A, E>(effect: Effect.Effect<A, E, unknown>) => {
  const withServices = effect.pipe(
    Effect.provide(secretsServices('app', 'prod', undefined)),
  );

  // SAFETY: secretsServices and Alchemist.layer provide everything a store needs (see the comment above); Store<unknown> just can't name it
  // oxlint-disable-next-line effecttsgo/unsafe-effect-type-assertion -- see the comment above
  const typed = withServices as Effect.Effect<A, E, Alchemist.Services>;

  return typed.pipe(Effect.provide(Alchemist.layer()), Effect.scoped);
};

const write = (stage: string) => ({
  name: 'SENTRY_AUTH_TOKEN',
  value: Redacted.make('typed-token-value-42'),
  comment: 'Sentry MCP',
  stage,
});

describe('InfisicalStore', () => {
  it.effect('names the target a stage writes to', () =>
    Effect.gen(function* () {
      const target = yield* provided(storeFor(fakeInfisical()).target('pr-42'));
      assert.strictEqual(
        target,
        `Infisical project ${PROJECT} environment dev`,
      );
    }),
  );

  it.effect(
    'creates a missing shared secret with the description as comment',
    () =>
      Effect.gen(function* () {
        const api = fakeInfisical();
        yield* provided(storeFor(api).write(write('prod')));
        const [created] = writes(api.sent);
        assert.strictEqual(created?.method, 'POST');
        assert.strictEqual(created?.path, '/api/v4/secrets/SENTRY_AUTH_TOKEN');
        assert.deepInclude(created?.body, {
          projectId: PROJECT,
          environment: 'prod',
          secretPath: '/',
          type: 'shared',
          secretValue: 'typed-token-value-42',
          secretComment: 'Sentry MCP',
        });
      }),
  );

  it.effect('updates a secret that exists, and reports that it exists', () =>
    Effect.gen(function* () {
      const api = fakeInfisical({ existing: ['prod/SENTRY_AUTH_TOKEN'] });
      const store = storeFor(api);
      const inProd = yield* provided(store.exists('SENTRY_AUTH_TOKEN', 'prod'));

      const inDev = yield* provided(
        store.exists('SENTRY_AUTH_TOKEN', 'dev_alice'),
      );

      assert.isTrue(inProd);
      assert.isFalse(inDev);
      yield* provided(store.write(write('prod')));
      assert.strictEqual(writes(api.sent)[0]?.method, 'PATCH');
    }),
  );

  it.effect('fails a write held for approval, naming the approval', () =>
    Effect.gen(function* () {
      const exit = yield* storeFor(fakeInfisical({ approval: true }))
        .write(write('prod'))
        .pipe(provided, Effect.exit);

      assert.isTrue(Exit.isFailure(exit));
      assert.include(String(exit), 'approval-7');
    }),
  );

  it.effect(
    'explains a refused write without the value, naming the target',
    () =>
      Effect.gen(function* () {
        const exit = yield* storeFor(fakeInfisical({ forbid: true }))
          .write(write('prod'))
          .pipe(provided, Effect.exit);

        const text = String(exit);
        assert.isTrue(Exit.isFailure(exit));
        assert.include(text, `project ${PROJECT} environment prod`);
        assert.include(text, 'needs write access');
        assert.notInclude(text, 'typed-token-value-42');
      }),
  );

  it.effect('runs the guard first, and sends nothing when it fails', () =>
    Effect.gen(function* () {
      const api = fakeInfisical();

      const guard = ConfigProvider.layer(
        GuardRejected.make({ message: 'wrong Infisical host' }),
      );

      const exit = yield* storeFor(api, guard)
        .write(write('prod'))
        .pipe(provided, Effect.exit);

      assert.isTrue(Exit.isFailure(exit));
      assert.include(String(exit), 'wrong Infisical host');
      assert.deepStrictEqual(api.sent, []);
    }),
  );

  it.effect('passes a guard that succeeds', () =>
    Effect.gen(function* () {
      const api = fakeInfisical();
      // Passes the configuration through, as the generated guard does once
      // its check passes.
      const guard = ConfigProvider.layer(ConfigProvider.ConfigProvider);
      yield* provided(storeFor(api, guard).write(write('prod')));
      assert.strictEqual(writes(api.sent).length, 1);
    }),
  );
});
