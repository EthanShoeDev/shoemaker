import * as Domain from '@alchemy.run/domain';
import { SecureRandom } from 'effect/crypto';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Socket from 'effect/socket/Socket';
import * as Str from 'effect/String';
import { BrowserHost } from 'effect/ui/html';

import { ActorName } from '../../domain/src/actor.ts';
import { BoardApi } from '../../domain/src/board-api.api.ts';
import { ChannelId } from '../../domain/src/channel/channel.id.ts';
import { Board } from './board.ts';

/** Who this browser is signed in as: `GET /api/session` reads its cookies. */
const signedInAs = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;
  const response = yield* client.get('/api/session');
  if (response.status !== 200) return Option.none<ActorName>();
  const body = yield* response.json;
  return Schema.decodeUnknownOption(Schema.Struct({ actor: ActorName }))(
    body,
  ).pipe(Option.map(({ actor }) => actor));
}).pipe(Effect.orElseSucceed(() => Option.none<ActorName>()));

/**
 * The board Api for the life of the app, on this origin, so the browser sends
 * its session cookies with every call and every live read. Commands and live
 * reads share one WebSocket; each read pushes every change.
 */
const BoardConnection = BoardApi.layerClient.pipe(
  Layer.provide(Domain.protocolWebSocket(`${location.origin}/api`)),
  Layer.provide(Socket.layerWebSocketConstructorGlobal),
);

const Main = Layer.unwrap(
  Effect.gen(function* () {
    const root = yield* Effect.fromNullishOr(document.querySelector('#root'));
    const random = yield* SecureRandom.SecureRandom;
    return BrowserHost.mount(
      Board,
      {
        actor: yield* signedInAs,
        // `?channel=security` opens another channel.
        channel: ChannelId.make(
          new URLSearchParams(location.search).get('channel') ?? 'dev',
        ),
        // Names this page's new threads, so each is unique across reloads.
        session: yield* random.uuidV4().pipe(Effect.map(Str.slice(0, 8))),
      },
      root,
    );
  }),
).pipe(
  Layer.provide(BoardConnection),
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(SecureRandom.layerWebCrypto),
);

Layer.launch(Main).pipe(Effect.runFork);
