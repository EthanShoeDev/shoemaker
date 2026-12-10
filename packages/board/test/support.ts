import * as Domain from '@alchemy.run/domain';
import * as Effect from 'effect/Effect';
import * as HttpRouter from 'effect/http/HttpRouter';
import * as Layer from 'effect/Layer';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';

import { Board, BoardHandlers } from '../domain/src/Board.model.ts';
import type { Session } from '../domain/src/Session.middleware.ts';
import { BoardRoutes } from '../server/src/BoardRoutes.ts';
import { BoardToken, SessionLive } from '../server/src/Session.ts';
import { mcpClient } from '../server/test/harness.ts';

/** The token of the stage the tests run against. */
export const TOKEN = 'test-token';

/** This stage's token, as the Worker reads it from its state. */
export const StageToken = Redacted.make(TOKEN).pipe(
  Effect.succeed,
  Layer.succeed(BoardToken),
);

/** The shared-token Session the board's Worker serves with. */
export const SharedSession = SessionLive.pipe(Layer.provideMerge(StageToken));

/** The board's Worker routes, hosted in memory, with `session` deciding who acts. */
export const routesWith = (session: Layer.Layer<Session | BoardToken>) =>
  BoardRoutes.pipe(
    Layer.provide(
      session.pipe(
        Layer.provideMerge(Board.layer(BoardHandlers)),
        Layer.provide(Domain.InMemory),
      ),
    ),
  );

/** The routes served in process: `fetch` reaches them as it reaches the Worker. */
export const servedWith = (session: Layer.Layer<Session | BoardToken>) =>
  Effect.gen(function* () {
    const { handler, dispose } = HttpRouter.toWebHandler(routesWith(session), {
      disableLogger: true,
    });
    yield* Effect.addFinalizer(() => Effect.promise(dispose));
    // Bun's fetch type also carries `preconnect`, which no test calls.
    return ((input: RequestInfo | URL, init?: RequestInit) =>
      handler(new Request(input, init))) as typeof globalThis.fetch;
  });

const Json = Schema.fromJsonString(Schema.Unknown);

/** A JSON text the board printed or answered, parsed. */
export const parseJson = Schema.decodeUnknownEffect(Json);

/** What an MCP `tools/call` answers. */
export const ToolResult = Schema.Struct({
  isError: Schema.optional(Schema.Boolean),
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
});

/** What an MCP `tools/list` answers. */
export const ToolList = Schema.Struct({
  tools: Schema.Array(Schema.Struct({ name: Schema.String })),
});

/** Where the in-process board answers. */
export const URL = 'http://board.test';

/** Upstream's MCP client (server/test/harness.ts), with its answers `unknown`. */
export const mcpOver = (token: string, fetch: typeof globalThis.fetch) => {
  const { tools, call } = mcpClient(URL, token, fetch);
  const listed: Effect.Effect<unknown, unknown> = tools;
  return {
    tools: listed,
    callAs: (
      actor: string | undefined,
      name: string,
      args: unknown,
    ): Effect.Effect<unknown, unknown> => call(actor, name, args),
  };
};
