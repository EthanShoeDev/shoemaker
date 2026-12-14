import * as Domain from '@alchemy.run/domain';
import * as Arr from 'effect/Array';
import * as Command from 'effect/cli/Command';
import * as ConfigProvider from 'effect/ConfigProvider';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as Path from 'effect/Path';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Schema from 'effect/Schema';
import * as Stdio from 'effect/Stdio';
import * as Terminal from 'effect/Terminal';

import { board } from '../../cli/src/board.ts';
import { sessionHeaders } from '../../domain/src/session.middleware.ts';

type Fetch = typeof globalThis.fetch;

/** JSON text, decoded no further than `unknown`. */
const Json = Schema.fromJsonString(Schema.Unknown);

/** A JSON-RPC response: the board's answer is its `result`. */
const RpcResponse = Schema.Struct({ result: Schema.optional(Schema.Unknown) });

/** The board's `/mcp` endpoint could not be reached, or did not answer JSON. */
class McpRequestFailed extends Schema.TaggedError<
  McpRequestFailed,
  { readonly brand: unique symbol }
>()('McpRequestFailed', { cause: Schema.Defect() }) {}

/**
 * A sessionless MCP client for the board's `/mcp` endpoint: one JSON-RPC
 * request per call, signed in as `actor` with the board's token.
 */
export const mcpClient = (
  url: string,
  token: string,
  fetch: Fetch = globalThis.fetch,
) => {
  const request = Effect.fn(function* (
    method: string,
    headers: Record<string, string>,
    tool?: { readonly name: string; readonly arguments: unknown },
  ) {
    const body = yield* Schema.encodeEffect(Json)({
      jsonrpc: '2.0',
      id: 1,
      method,
      params: {
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientInfo': {
            name: 'test',
            version: '1.0.0',
          },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
        ...tool,
      },
    });
    const response = yield* Effect.tryPromise({
      try: () =>
        fetch(`${url}/mcp`, {
          method: 'POST',
          signal: AbortSignal.timeout(30_000),
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'mcp-protocol-version': '2026-07-28',
            'mcp-method': method,
            ...(tool === undefined ? {} : { 'mcp-name': tool.name }),
            ...headers,
          },
          body,
        }),
      catch: (cause) => McpRequestFailed.make({ cause }),
    });
    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: (cause) => McpRequestFailed.make({ cause }),
    });
    const { result } = yield* Schema.decodeEffect(
      Schema.fromJsonString(RpcResponse),
    )(text);
    return result;
  });
  return {
    tools: request('tools/list', {}),
    call: (actor: string | undefined, name: string, args: unknown) =>
      request(
        'tools/call',
        actor === undefined ? {} : sessionHeaders(token, actor),
        { name, arguments: args },
      ),
    /** Call a tool with exactly these headers, such as a browser's cookies. */
    callWith: (headers: Record<string, string>, name: string, args: unknown) =>
      request('tools/call', headers, { name, arguments: args }),
  };
};

/** The CLI's environment with no terminal: how a script or an agent runs it. */
const CliEnvironment = Layer.mergeAll(
  FileSystem.layerNoop({}),
  Path.layer,
  Stdio.layerTest({}),
  Layer.succeed(
    Terminal.Terminal,
    Terminal.make({
      columns: Effect.succeed(120),
      rows: Effect.succeed(24),
      size: Effect.die('unused'),
      readInput: Effect.die('unused'),
      readLine: Effect.die('unused'),
      display: () => Effect.void,
    }),
  ),
  Layer.succeed(
    ChildProcessSpawner.ChildProcessSpawner,
    ChildProcessSpawner.make(() => Effect.die('unused')),
  ),
);

/**
 * Run `board <args>` against the Api at `${url}/api` as `actor`, as the CLI
 * runs from a shell: what it prints to stdout (parsed JSON) and stderr.
 */
export const runCli = (
  url: string,
  token: string,
  fetch: Fetch = globalThis.fetch,
) =>
  Effect.fn(function* (actor: string, args: ReadonlyArray<string>) {
    const stdout: Array<string> = [];
    const stderr: Array<string> = [];
    const console: Console.Console = {
      ...globalThis.console,
      log: (...line: ReadonlyArray<unknown>) =>
        void stdout.push(Arr.join(Arr.map(line, String), ' ')),
      error: (...line: ReadonlyArray<unknown>) =>
        void stderr.push(Arr.join(Arr.map(line, String), ' ')),
    };
    yield* Command.runWith(board, { version: '1.0.0' })(args).pipe(
      Effect.provide([
        Domain.protocolHttp(`${url}/api`).pipe(
          Layer.provide(FetchHttpClient.layer),
        ),
        CliEnvironment,
        ConfigProvider.layer(
          ConfigProvider.fromUnknown({
            BOARD_TOKEN: token,
            BOARD_ACTOR: actor,
          }),
        ),
      ]),
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.provideService(Console.Console, console),
      // As `bin.ts` runs it.
      Effect.provideService(Domain.DefaultConsistency, 'strong'),
      Effect.exit,
    );
    const out = Arr.join(stdout, '\n');
    return {
      stdout: out === '' ? undefined : yield* Schema.decodeEffect(Json)(out),
      stderr: Arr.join(stderr, '\n'),
    };
  });
