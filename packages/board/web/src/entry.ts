import * as Domain from "@alchemy.run/domain";
import { ActorName } from "../../domain/src/Actor.ts";
import { BoardApi } from "../../domain/src/BoardApi.api.ts";
import { ChannelId } from "../../domain/src/Channel/Channel.id.ts";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Socket from "effect/socket/Socket";
import { BrowserHost } from "effect/ui/html";
import { Board } from "./Board.ts";

/** Who this browser is signed in as: `GET /api/session` reads its cookies. */
const signedInAs = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;
  const response = yield* client.get("/api/session");
  if (response.status !== 200) return Option.none<ActorName>();
  const body = yield* response.json;
  return Schema.decodeUnknownOption(Schema.Struct({ actor: ActorName }))(body).pipe(
    Option.map(({ actor }) => actor),
  );
}).pipe(Effect.catch(() => Effect.succeed(Option.none<ActorName>())));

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
    const root = yield* Effect.fromNullishOr(document.getElementById("root"));
    return BrowserHost.mount(
      Board,
      {
        actor: yield* signedInAs,
        // `?channel=security` opens another channel.
        channel: ChannelId.make(new URLSearchParams(location.search).get("channel") ?? "dev"),
        // Names this page's new threads, so each is unique across reloads.
        session: crypto.randomUUID().slice(0, 8),
      },
      root,
    );
  }),
).pipe(Layer.provide(BoardConnection), Layer.provide(FetchHttpClient.layer));

Layer.launch(Main).pipe(Effect.runFork);
