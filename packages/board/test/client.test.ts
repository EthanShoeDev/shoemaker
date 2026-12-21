import * as Cloudflare from '@alchemy.run/cloudflare';
import { afterAll, beforeAll, describe, expect, it } from '@effect/vitest';
import { stackConstant } from 'alchemy/Runtime/Bootstrap';
import { Effect, Layer, Redacted, String } from 'effect';
import { FetchHttpClient } from 'effect/http';

import { BoardApi } from '../domain/src/board-api.api.ts';
import { ChannelId } from '../domain/src/channel/channel.id.ts';
import { LIMITS } from '../domain/src/limits.ts';
import { ThreadId } from '../domain/src/thread/thread.id.ts';
import { BoardWorker } from '../server/src/board-worker.ts';
import * as BoardClient from '../src/client.ts';
import {
  servedWith,
  SharedSession,
  StageToken,
  TOKEN,
  URL,
} from './support.ts';

const channel = ChannelId.make('engine-gaps');
const threadId = ThreadId.make('gap-geometry-curved-wall');

const start = {
  threadId,
  channel,
  title: 'Curved walls',
  text: 'A curved living-room wall.',
};

/** The board served in process, reached over its URL. */
const overUrl = (token: string) =>
  Layer.unwrap(
    SharedSession.pipe(
      servedWith,
      Effect.map((fetch) =>
        BoardClient.layer(`${URL}/api`, {
          token: Redacted.make(token),
          actor: 'site-agent',
        }).pipe(
          Layer.provide(
            FetchHttpClient.layer.pipe(
              Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fetch)),
            ),
          ),
        ),
      ),
    ),
  );

/**
 * Binding the tag asks, in its type, for what deploy time resolves it with:
 * `BoardWorker`'s Layer and the stack's providers. A running Worker resolves
 * it from its env with neither, as here.
 */
const deployTimeOnly = <A, E, R>(
  layer: Layer.Layer<A, E, R>,
): Layer.Layer<A, E, Exclude<R, BoardWorker | Cloudflare.Providers>> =>
  // SAFETY: the layer needs BoardWorker and the Cloudflare providers only while deploying; in process nothing yields them.
  // oxlint-disable-next-line effecttsgo/unsafe-effect-type-assertion -- drops only the two deploy-time requirements named in the type
  layer as Layer.Layer<A, E, Exclude<R, BoardWorker | Cloudflare.Providers>>;

/**
 * The board served in process, reached as a Worker in its stack reaches it at
 * runtime: a service binding named `BoardWorker`, in an env that holds none
 * of the board's Durable Objects. Had binding run the board's implementation,
 * as binding the example's one class did, it would die looking for them.
 */
const overBinding = SharedSession.pipe(
  servedWith,
  Effect.map((fetch) =>
    BoardClient.layerBinding({ actor: 'site-agent' }).pipe(
      Layer.provide(StageToken),
      Layer.provide(
        Layer.succeed(Cloudflare.WorkerEnvironment, {
          BoardWorker: {
            fetch: (input: string, init: RequestInit) => fetch(input, init),
          },
        }),
      ),
      Layer.provide(stackConstant('host', 'test')),
    ),
  ),
  Layer.unwrap,
  deployTimeOnly,
);

describe('a host acting on the board', () => {
  // What a deployed Worker runs under; bindings take their runtime path.
  beforeAll(() => {
    Reflect.set(globalThis, '__ALCHEMY_RUNTIME__', true);
  });
  afterAll(() => {
    Reflect.deleteProperty(globalThis, '__ALCHEMY_RUNTIME__');
  });

  it.live('a Worker binds the board and starts a thread as its actor', () =>
    Effect.gen(function* () {
      const board = yield* BoardApi.Client;
      yield* board.StartThread(start, { consistency: 'strong' });
      const listed = yield* board.ChannelBoard.get(channel);
      expect(listed?.threads[threadId]?.author).toBe('site-agent');
    }).pipe(Effect.provide(overBinding)),
  );

  it.live('a refusal reaches the host as the board answered it', () =>
    Effect.gen(function* () {
      const board = yield* BoardApi.Client;
      yield* board.StartThread(start, { consistency: 'strong' });

      const refused = yield* Effect.flip(
        board.PostMessage({
          threadId,
          text: String.repeat(LIMITS.text + 1)('x'),
        }),
      );

      expect(refused._tag).toBe('LimitReached');
    }).pipe(Effect.provide(overBinding)),
  );

  it.live('a program reaches the board over its URL', () =>
    Effect.gen(function* () {
      const board = yield* BoardApi.Client;
      yield* board.StartThread(start, { consistency: 'strong' });
      const listed = yield* board.ChannelBoard.get(channel);
      expect(listed?.threads[threadId]?.author).toBe('site-agent');
    }).pipe(Effect.provide(overUrl(TOKEN))),
  );

  it.live("a token that isn't the stage's is refused", () =>
    Effect.gen(function* () {
      const board = yield* BoardApi.Client;
      const refused = yield* Effect.flip(board.StartThread(start));
      expect(refused._tag).toBe(
        'shoemaker-board/domain/src/session.middleware/Unauthorized',
      );
    }).pipe(Effect.provide(overUrl('another-stage'))),
  );
});
