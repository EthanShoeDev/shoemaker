import { assert, describe, it } from '@effect/vitest';
import { Effect, Exit, Fiber, Layer } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import { TestClock } from 'effect/testing';

import { onNpm } from '../../../scripts/lib/packages.ts';

// A registry that answers each request with the next status, then the last one.
const registry = (...statuses: ReadonlyArray<number>) => {
  let requests = 0;

  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.sync(() => {
        const status = statuses[Math.min(requests, statuses.length - 1)];
        requests += 1;

        return HttpClientResponse.fromWeb(
          request,
          new Response(null, { status: status ?? 500 }),
        );
      }),
    ),
  );

  return { layer, requests: () => requests };
};

const ask = (layer: Layer.Layer<HttpClient.HttpClient>) =>
  Effect.gen(function* () {
    const fiber = yield* onNpm('shoemaker/1.0.0').pipe(
      Effect.provide(layer),
      Effect.exit,
      Effect.forkChild,
    );

    yield* TestClock.adjust('1 minute');

    return yield* Fiber.join(fiber);
  });

describe('onNpm', () => {
  it.effect('tells a published version from one npm has never seen', () =>
    Effect.gen(function* () {
      const published = yield* ask(registry(200).layer);
      assert.deepStrictEqual(published, Exit.succeed(true));
      const unknown = yield* ask(registry(404).layer);
      assert.deepStrictEqual(unknown, Exit.succeed(false));
    }),
  );

  it.effect('fails when npm gives neither answer', () =>
    Effect.gen(function* () {
      const outage = yield* ask(registry(503).layer);
      assert.isTrue(Exit.isFailure(outage));
      const refused = yield* ask(registry(403).layer);
      assert.isTrue(Exit.isFailure(refused));
    }),
  );

  it.effect('asks again after a transient error', () =>
    Effect.gen(function* () {
      const { layer, requests } = registry(503, 200);
      const answer = yield* ask(layer);
      assert.deepStrictEqual(answer, Exit.succeed(true));
      assert.strictEqual(requests(), 2);
    }),
  );
});
