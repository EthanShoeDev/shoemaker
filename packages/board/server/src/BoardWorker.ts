import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as DomainAi from "@alchemy.run/domain/Ai";
import type { BoardApi } from "../../domain/src/BoardApi.api.ts";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as Layer from "effect/Layer";
import { BoardLive } from "./BoardLive.ts";
import { BoardRoutes } from "./BoardRoutes.ts";
import type { BoardToken } from "./Session.ts";

/**
 * The board's Worker: the Api on `/api` and its MCP server on `/mcp`.
 *
 * Only a tag, so another Worker can bind it (`Cloudflare.Fetch(BoardWorker)`)
 * without running it: a binding runs a Worker class it is given, and this
 * one's implementation looks up the board's Durable Objects, which only this
 * Worker has. The implementation is the default export, which the stack
 * provides and a bundle that imports only the tag drops ("Worker Layer" in
 * `@alchemy.run/cloudflare`'s Worker docs).
 */
export class BoardWorker extends Cloudflare.Worker<BoardWorker, {}>()("BoardWorker") {}

export default BoardWorker.make(
  { main: import.meta.url },
  Effect.gen(function* () {
    // The hosted board and its middleware, resolved once at init for the routes.
    const board = yield* Effect.context<DomainAi.Services<typeof BoardApi> | BoardToken>();
    return {
      fetch: HttpRouter.toHttpEffect(
        BoardRoutes.pipe(Layer.provide(Layer.succeedContext(board)), Layer.orDie),
      ),
    };
  }).pipe(Effect.provide(BoardLive)),
);
