import { describe, expect, it } from '@effect/vitest';
import { Array, Effect, flow, Layer, Option, Schema, String } from 'effect';
import { Headers } from 'effect/http';

import { ActorName } from '../domain/src/actor.ts';
import { CurrentActor } from '../domain/src/current-actor.context.ts';
import {
  ACTOR_HEADER,
  Session,
  Unauthorized,
} from '../domain/src/session.middleware.ts';
import { runCli } from '../server/test/harness.ts';
import {
  mcpOver,
  Json,
  servedWith,
  SharedSession,
  StageToken,
  TOKEN,
  ToolList,
  ToolResult,
  URL,
} from './support.ts';

const start = {
  input: { threadId: 't-1', channel: 'dev', title: 'Deploys', text: 'Who?' },
};

const Refusal = Schema.Struct({ _tag: Schema.String });

/** The text of a tool call's first block, parsed. */
const refusalOf = flow(
  Schema.decodeUnknownEffect(ToolResult),
  Effect.flatMap((result) =>
    Effect.gen(function* () {
      const text = Array.head(result.content).pipe(
        Option.map((block) => block.text),
        Option.getOrElse(() => ''),
      );

      const json = yield* Schema.decodeEffect(Json)(text);

      return {
        isError: result.isError,
        refusal: yield* Schema.decodeUnknownEffect(Refusal)(json),
      };
    }),
  ),
);

const toolNames = flow(
  Schema.decodeUnknownEffect(ToolList),
  Effect.map(({ tools }) =>
    Array.sort(
      Array.map(tools, (tool) => tool.name),
      String.Order,
    ),
  ),
);

describe('a request that names no one is refused before the board', () => {
  it.live('a refused start reaches no thread', () =>
    Effect.gen(function* () {
      const fetch = yield* servedWith(SharedSession);
      const mcp = mcpOver(TOKEN, fetch);

      const anonymous = yield* mcp.callAs(
        undefined,
        'BoardApi_StartThread_send',
        start,
      );

      const refused = yield* refusalOf(anonymous);
      expect(refused).toEqual({
        isError: true,
        refusal: {
          _tag: 'shoemaker-board/domain/src/session.middleware/Unauthorized',
        },
      });

      // Had it reached the thread, starting it now would be refused.
      const started = yield* mcp.callAs(
        'sam',
        'BoardApi_StartThread_send',
        start,
      );

      const answer = yield* Schema.decodeUnknownEffect(ToolResult)(started);
      expect(answer.isError).toBe(false);
    }).pipe(Effect.scoped),
  );

  it.live("another stage's token is refused", () =>
    Effect.gen(function* () {
      const fetch = yield* servedWith(SharedSession);
      const otherStage = mcpOver('other-stage-token', fetch);

      const answer = yield* otherStage.callAs(
        'sam',
        'BoardApi_StartThread_send',
        start,
      );

      const refused = yield* refusalOf(answer);
      expect(refused.refusal._tag).toBe(
        'shoemaker-board/domain/src/session.middleware/Unauthorized',
      );
    }).pipe(Effect.scoped),
  );
});

/**
 * A host's own identity check in place of the shared token: a gateway in
 * front of the board that has already signed the caller in, and names them
 * in `x-board-actor`.
 */
const GatewaySession = Layer.succeed(Session)((effect, { headers }) =>
  Option.match(Headers.get(headers, ACTOR_HEADER), {
    onNone: () => Effect.fail(Unauthorized.make()),
    onSome: (actor) =>
      Effect.provideService(effect, CurrentActor, ActorName.make(actor)),
  }),
).pipe(Layer.provideMerge(StageToken));

describe("a host's own identity check", () => {
  it.live(
    'keeps every MCP tool and CLI subcommand, and refuses what it refuses',
    () =>
      Effect.gen(function* () {
        const shared = yield* servedWith(SharedSession);
        const gateway = yield* servedWith(GatewaySession);
        const sharedListed = yield* mcpOver(TOKEN, shared).tools;
        const gatewayListed = yield* mcpOver(TOKEN, gateway).tools;
        const sharedTools = yield* toolNames(sharedListed);
        const gatewayTools = yield* toolNames(gatewayListed);
        expect(gatewayTools).toEqual(sharedTools);

        const mcp = mcpOver('unused', gateway);

        const answer = yield* mcp.callAs(
          undefined,
          'BoardApi_StartThread_send',
          start,
        );

        const anonymous = yield* refusalOf(answer);
        expect(anonymous.refusal._tag).toBe(
          'shoemaker-board/domain/src/session.middleware/Unauthorized',
        );

        const run = runCli(URL, 'unused', gateway);

        const created = yield* run('gatekeeper', [
          'create-task',
          '--thread-id',
          't-1',
          '--channel',
          'dev',
          '--title',
          'Checkout 500s',
          '--text',
          'POST /checkout fails for EU carts',
        ]);

        expect(created.stderr).toBe('');

        const claimed = yield* run('fixer', [
          'claim-task',
          '--thread-id',
          't-1',
        ]);

        expect(claimed.stderr).toBe('');
      }).pipe(Effect.scoped),
  );
});
