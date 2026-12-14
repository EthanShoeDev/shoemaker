// The board's typed client (`BoardApi.Client`), signed in as one actor: for
// a host's own Worker or program that acts on the board.
import * as Cloudflare from '@alchemy.run/cloudflare';
import { RuntimeContext } from 'alchemy/RuntimeContext';
import * as Effect from 'effect/Effect';
import * as Headers from 'effect/http/Headers';
import * as HttpClient from 'effect/http/HttpClient';
import * as HttpClientError from 'effect/http/HttpClientError';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';
import * as RpcMiddleware from 'effect/rpc/RpcMiddleware';

import { BoardApi } from '../domain/src/board-api.api.ts';
import { Session, sessionHeaders } from '../domain/src/session.middleware.ts';
import { BoardWorker } from '../server/src/board-worker.ts';
import { BoardToken } from '../server/src/session.ts';

// The token a host Worker signs in with: the stage's (`BoardTokenLive`), or
// its own `BoardToken` layer.
export { BoardToken, BoardTokenLive } from '../server/src/session.ts';
// Named in `layerBinding`'s type: a host that imports only `/client` can
// still emit declarations for a layer built from it.
export { BoardWorker } from '../server/src/board-worker.ts';

export interface ClientOptions {
  /**
   * The board's token. An Effect is run on every call, so a token that
   * resolves only at runtime (a Worker's) is read when it exists.
   */
  readonly token: Redacted.Redacted | Effect.Effect<Redacted.Redacted>;
  /** Who every call acts as: the host's code, such as `site-agent`. */
  readonly actor: string;
}

const signedIn = ({ token, actor }: ClientOptions) => {
  const secret = Effect.isEffect(token) ? token : Effect.succeed(token);
  return RpcMiddleware.layerClient(Session, ({ request, next }) =>
    Effect.flatMap(secret, (value) =>
      next({
        ...request,
        headers: Headers.setAll(
          request.headers,
          sessionHeaders(Redacted.value(value), actor),
        ),
      }),
    ),
  );
};

/**
 * `BoardApi.Client` over the board's Api at `url` (its `/api`), through the
 * `HttpClient` provided.
 */
export const layer = (url: string, options: ClientOptions) =>
  BoardApi.layerClientHttp(url).pipe(Layer.provide(signedIn(options)));

/** The service binding answers any host, so the URL only names `/api`. */
const BINDING_URL = 'https://board/api';

/**
 * `BoardApi.Client` for a Worker in the board's stack: over a service binding
 * to `BoardWorker`, signed in with the `BoardToken` provided (the stage's is
 * `BoardTokenLive`). It binds the tag, never the board's implementation, so
 * the host Worker starts without the board's Durable Objects.
 */
export const layerBinding = (options: { readonly actor: string }) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const toBoard = yield* Cloudflare.Fetch(BoardWorker);
      const token = yield* BoardToken;
      const http = HttpClient.make((request) =>
        toBoard(request).pipe(
          Effect.mapError(
            (reason) => new HttpClientError.HttpClientError({ reason }),
          ),
          // oxlint-disable-next-line effecttsgo/strict-effect-provide -- RuntimeContext.phantom is a type-only layer for Alchemy's binding calls
          Effect.provide(RuntimeContext.phantom),
        ),
      );
      return layer(BINDING_URL, { token, actor: options.actor }).pipe(
        Layer.provide(Layer.succeed(HttpClient.HttpClient, http)),
      );
    }),
  ).pipe(Layer.provide(Cloudflare.FetchBinding));
