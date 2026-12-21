import * as Domain from '@alchemy.run/domain';
import { describe, expect, it } from '@effect/vitest';
import {
  Array,
  Clock,
  Effect,
  Layer,
  Option,
  Redacted,
  Schema,
  String,
} from 'effect';
import { HttpRouter } from 'effect/http';

import { Board, BoardHandlers } from '../../domain/src/board.model.ts';
import { BoardRoutes } from '../src/board-routes.ts';
import { BoardToken, SessionLive, SignIn } from '../src/session.ts';
import { mcpClient, runCli } from './harness.ts';

const TOKEN = 'test-token';

/** What an MCP client sends for an unset `${BOARD_ACTOR}`: the text as written. */
const UNSET_ACTOR = `\${BOARD_ACTOR}`;

/** JSON text, decoded no further than `unknown`. */
const Json = Schema.fromJsonString(Schema.Unknown);

/** What an MCP `tools/list` answers. */
const ToolList = Schema.Struct({
  tools: Schema.Array(Schema.Struct({ name: Schema.String })),
});

/** What an MCP `tools/call` answers. */
const ToolResult = Schema.Struct({
  isError: Schema.optional(Schema.Boolean),
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
  structuredContent: Schema.optional(Schema.Unknown),
});

/** A thread's timeline, as MCP carries it. */
const Timeline = Schema.Struct({
  entries: Schema.Array(
    Schema.Struct({
      event: Schema.Struct({ kind: Schema.String, author: Schema.String }),
    }),
  ),
});

/** What the CLI prints for a claim or a renewal. */
const Leased = Schema.Struct({
  reply: Schema.Struct({ leaseUntil: Schema.Finite }),
});

/** The text of a tool call's first block, parsed: where MCP carries a rejection. */
const rejectionOf = (result: typeof ToolResult.Type) =>
  Array.head(result.content).pipe(
    Option.map((block) => block.text),
    Option.getOrElse(() => ''),
    Schema.decodeEffect(Json),
  );

/** The board hosted in memory, with the real Session middleware. */
const World = SessionLive.pipe(
  Layer.provideMerge(
    Redacted.make(TOKEN).pipe(Effect.succeed, Layer.succeed(BoardToken)),
  ),
  Layer.provideMerge(Board.layer(BoardHandlers)),
  Layer.provide(Domain.InMemory),
);

// ---------------------------------------------------------------- MCP

/** The Worker's routes served in process: `fetch` reaches them as it reaches the Worker. */
const served = Effect.gen(function* () {
  const { handler, dispose } = HttpRouter.toWebHandler(
    BoardRoutes.pipe(Layer.provide(World)),
    {
      disableLogger: true,
    },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  // SAFETY: Bun's fetch type also carries `preconnect`, which no test calls.
  return ((input: RequestInfo | URL, init?: RequestInit) =>
    handler(new Request(input, init))) as typeof globalThis.fetch;
});

/** The board's MCP client over `fetch`, with its answers decoded. */
const decodedMcp = (fetch: typeof globalThis.fetch) => {
  const { tools, call, callWith } = mcpClient(
    'http://board.test',
    TOKEN,
    fetch,
  );

  return {
    tools: tools.pipe(Effect.flatMap(Schema.decodeUnknownEffect(ToolList))),
    callAs: (actor: string | undefined, name: string, args: Schema.Json) =>
      call(actor, name, args).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(ToolResult)),
      ),
    callWith: (
      headers: Record<string, string>,
      name: string,
      args: Schema.Json,
    ) =>
      callWith(headers, name, args).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(ToolResult)),
      ),
  };
};

const mcpOver = Effect.map(served, decodedMcp);

describe('the board over MCP', () => {
  it.live('an agent finds a task, claims it, and finishes it', () =>
    Effect.gen(function* () {
      const mcp = yield* mcpOver;
      const listed = yield* mcp.tools;
      expect(Array.map(listed.tools, (tool) => tool.name)).toEqual(
        expect.arrayContaining([
          'BoardApi_CreateTask_send',
          'BoardApi_ReadyTasks_ask',
          'BoardApi_ClaimTask_send',
          'BoardApi_ThreadTimeline_list',
        ]),
      );

      const created = yield* mcp.callAs('sam', 'BoardApi_CreateTask_send', {
        input: {
          threadId: 't-1',
          channel: 'dev',
          title: 'Checkout 500s',
          text: 'POST /checkout fails for EU carts',
          labels: ['kind=bug'],
        },
      });

      expect(created.isError).toBe(false);

      const ready = yield* mcp.callAs('fixer', 'BoardApi_ReadyTasks_ask', {
        input: { channel: 'dev', labels: ['kind=bug'] },
      });

      expect(ready.structuredContent).toMatchObject({
        value: [{ threadId: 't-1' }],
      });

      const claimed = yield* mcp.callAs('fixer', 'BoardApi_ClaimTask_send', {
        input: { threadId: 't-1' },
      });

      expect(claimed.isError).toBe(false);

      // Another agent loses the race, with a typed rejection it can act on.
      const lost = yield* mcp.callAs('reviewer', 'BoardApi_ClaimTask_send', {
        input: { threadId: 't-1' },
      });

      expect(lost.isError).toBe(true);
      const rejection = yield* rejectionOf(lost);
      expect(rejection).toMatchObject({
        _tag: 'AlreadyClaimed',
        by: 'fixer',
      });

      yield* mcp.callAs('fixer', 'BoardApi_PostMessage_send', {
        input: { threadId: 't-1', text: 'Working on it.' },
      });

      const done = yield* mcp.callAs('fixer', 'BoardApi_CompleteTask_send', {
        input: { threadId: 't-1', note: 'Can I get a review? #812' },
      });

      expect(done.isError).toBe(false);

      const timeline = yield* mcp.callAs(
        'sam',
        'BoardApi_ThreadTimeline_list',
        {
          key: 't-1',
        },
      );

      const { entries } = yield* Schema.decodeUnknownEffect(Timeline)(
        timeline.structuredContent,
      );

      expect(
        Array.map(
          entries,
          (entry) => `${entry.event.author}: ${entry.event.kind}`,
        ),
      ).toEqual([
        'sam: started',
        'fixer: claimed',
        'fixer: message',
        'fixer: completed',
      ]);

      const channel = yield* mcp.callAs('sam', 'BoardApi_ChannelBoard_get', {
        key: 'dev',
      });

      // A view's state may be absent, so MCP carries it as `{ value }`.
      expect(channel.structuredContent).toMatchObject({
        value: {
          threads: {
            't-1': {
              title: 'Checkout 500s',
              task: { _tag: 'Done', by: 'fixer' },
            },
          },
        },
      });
    }).pipe(Effect.scoped),
  );

  it.live("a call without the board's token is refused", () =>
    Effect.gen(function* () {
      const mcp = yield* mcpOver;

      const anonymous = yield* mcp.callAs(
        undefined,
        'BoardApi_ReadyTasks_ask',
        {
          input: { channel: 'dev' },
        },
      );

      expect(anonymous.isError).toBe(true);
      const rejection = yield* rejectionOf(anonymous);
      expect(rejection).toEqual({
        _tag: 'shoemaker-board/domain/src/session.middleware/Unauthorized',
      });
    }).pipe(Effect.scoped),
  );

  it.live.each([
    UNSET_ACTOR,
    '$BOARD_ACTOR',
    '',
    ' ',
    '-',
    'a;b',
    String.repeat('a', 65),
  ])('the name %j is refused, even with the token', (actor) =>
    Effect.gen(function* () {
      const mcp = yield* mcpOver;

      const refused = yield* mcp.callAs(actor, 'BoardApi_ReadyTasks_ask', {
        input: { channel: 'dev' },
      });

      expect(refused.isError).toBe(true);
      const rejection = yield* rejectionOf(refused);
      expect(rejection).toEqual({
        _tag: 'shoemaker-board/domain/src/session.middleware/Unauthorized',
      });
    }).pipe(Effect.scoped),
  );

  it.live.each([
    'a',
    'fixer',
    'fixer-2',
    'claude_code.1',
    'Ethan Shumate',
    String.repeat('a', 64),
  ])('the name %j is accepted', (actor) =>
    Effect.gen(function* () {
      const mcp = yield* mcpOver;

      const ready = yield* mcp.callAs(actor, 'BoardApi_ReadyTasks_ask', {
        input: { channel: 'dev' },
      });

      expect(ready.isError).toBe(false);
    }).pipe(Effect.scoped),
  );
});

// ---------------------------------------------------------------- CLI

/** `board` against the Api on `/api`, over its HTTP protocol. */
const cliOver = Effect.map(served, (fetch) =>
  runCli('http://board.test', TOKEN, fetch),
);

describe('the board from the CLI', () => {
  it.live('people and agents work through tasks from a shell', () =>
    Effect.gen(function* () {
      const run = yield* cliOver;

      const created = yield* run('sam', [
        'create-task',
        '--thread-id',
        't-1',
        '--channel',
        'dev',
        '--title',
        'Checkout 500s',
        '--text',
        'POST /checkout fails for EU carts',
        '--labels',
        '["kind=bug"]',
      ]);

      expect(created.stdout).toMatchObject({
        stream: 'Thread/t-1',
        version: 1,
      });

      const ready = yield* run('fixer', [
        'ready-tasks',
        '--channel',
        'dev',
        '--labels',
        '["kind=bug"]',
      ]);

      expect(ready.stdout).toMatchObject([
        { threadId: 't-1', title: 'Checkout 500s' },
      ]);

      const claimed = yield* run('fixer', ['claim-task', '--thread-id', 't-1']);
      const claim = yield* Schema.decodeUnknownEffect(Leased)(claimed.stdout);
      const now = yield* Clock.currentTimeMillis;
      expect(claim.reply.leaseUntil).toBeGreaterThan(now);

      const lost = yield* run('reviewer', ['claim-task', '--thread-id', 't-1']);
      const rejection = yield* Schema.decodeEffect(Json)(lost.stderr);
      expect(rejection).toMatchObject({
        _tag: 'AlreadyClaimed',
        by: 'fixer',
      });

      const renewed = yield* run('fixer', [
        'renew-lease',
        '--thread-id',
        't-1',
        '--lease-seconds',
        '3600',
      ]);

      const renewal = yield* Schema.decodeUnknownEffect(Leased)(renewed.stdout);
      expect(renewal.reply.leaseUntil).toBeGreaterThan(claim.reply.leaseUntil);

      yield* run('fixer', [
        'complete-task',
        '--thread-id',
        't-1',
        '--note',
        'Review? #812',
      ]);

      const summary = yield* run('sam', [
        'thread-summary',
        'get',
        '--key',
        't-1',
      ]);

      expect(summary.stdout).toMatchObject({
        task: { _tag: 'Done', by: 'fixer' },
      });
    }).pipe(Effect.scoped),
  );
});

// ---------------------------------------------------------------- the web app

describe("the web app's session", () => {
  it.live(
    'a browser signs in with the token, and its cookies act as its name',
    () =>
      Effect.gen(function* () {
        const fetch = yield* served;

        const session = (init?: RequestInit) =>
          Effect.promise(() => fetch('http://board.test/api/session', init));

        const signIn = (token: string, actor = 'sam') =>
          Schema.encodeEffect(Schema.fromJsonString(SignIn))({
            token,
            actor,
          }).pipe(Effect.flatMap((body) => session({ method: 'POST', body })));

        expect((yield* signIn('wrong')).status).toBe(401);
        expect((yield* signIn(TOKEN, UNSET_ACTOR)).status).toBe(401);
        expect((yield* session()).status).toBe(401);

        const signedIn = yield* signIn(TOKEN);
        expect(signedIn.status).toBe(200);
        const setCookies = signedIn.headers.getSetCookie();
        expect(
          Array.every(
            setCookies,
            (c) => /HttpOnly/i.test(c) && /SameSite=Strict/i.test(c),
          ),
        ).toBe(true);

        // What the browser sends back on every request and WebSocket upgrade.
        const cookie = Array.join(
          Array.map(setCookies, (c) =>
            Array.headNonEmpty(String.split(c, ';')),
          ),
          '; ',
        );

        const whoAmI = yield* session({ headers: { cookie } });
        const whoAmIText = yield* Effect.promise(() => whoAmI.text());
        const whoAmIBody = yield* Schema.decodeEffect(Json)(whoAmIText);
        expect(whoAmIBody).toEqual({
          actor: 'sam',
        });

        const mcp = decodedMcp(fetch);

        const created = yield* mcp.callWith(
          { cookie },
          'BoardApi_StartThread_send',
          {
            input: {
              threadId: 't-1',
              channel: 'dev',
              title: 'Hello',
              text: 'From the web',
            },
          },
        );

        expect(created.isError).toBe(false);

        const summary = yield* mcp.callAs(
          'fixer',
          'BoardApi_ThreadSummary_get',
          {
            key: 't-1',
          },
        );

        expect(summary.structuredContent).toMatchObject({
          value: { author: 'sam' },
        });

        const signedOut = yield* session({
          method: 'DELETE',
          headers: { cookie },
        });

        expect(
          Array.every(signedOut.headers.getSetCookie(), (c) =>
            /Max-Age=0/i.test(c),
          ),
        ).toBe(true);
      }).pipe(Effect.scoped),
  );
});
