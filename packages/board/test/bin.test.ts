import { NodeHttpServer, NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as HttpRouter from 'effect/http/HttpRouter';
import * as HttpServer from 'effect/http/HttpServer';
import * as Layer from 'effect/Layer';
import { ChildProcess } from 'effect/process';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import { Json, routesWith, SharedSession, TOKEN } from './support.ts';

/** What a claim answers. */
const Claimed = Schema.Struct({
  reply: Schema.Struct({ leaseUntil: Schema.Finite }),
});

const BIN = `${import.meta.dirname}/../cli/src/bin.ts`;

/** The board's Worker routes, served in memory on a local port. */
const Served = HttpRouter.serve(routesWith(SharedSession), {
  disableLogger: true,
  disableListenLog: true,
}).pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(NodeServices.layer),
);

/** `board <args>` as a shell runs it: the bin under Bun, signed in as `actor`. */
const board = Effect.fnUntraced(function* (
  actor: string,
  args: ReadonlyArray<string>,
) {
  const url = yield* HttpServer.addressFormattedWith(Effect.succeed);
  const handle = yield* ChildProcess.make('bun', [BIN, ...args], {
    env: { BOARD_URL: url, BOARD_TOKEN: TOKEN, BOARD_ACTOR: actor },
    extendEnv: true,
  });
  const [stdout, stderr, code] = yield* Effect.all(
    [
      handle.stdout.pipe(Stream.decodeText, Stream.mkString),
      handle.stderr.pipe(Stream.decodeText, Stream.mkString),
      handle.exitCode,
    ],
    { concurrency: 'unbounded' },
  );
  return { stdout, stderr, code: Number(code) };
}, Effect.scoped);

describe('the board bin', () => {
  it.layer(Served)((it) => {
    it.effect(
      'prints a result on stdout, and a refusal as JSON on stderr with status 1',
      () =>
        Effect.gen(function* () {
          const created = yield* board('sam', [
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
          expect(created.code, created.stderr).toBe(0);

          const claimed = yield* board('fixer', [
            'claim-task',
            '--thread-id',
            't-1',
          ]);
          expect(claimed.code, claimed.stderr).toBe(0);
          const answer = yield* Schema.decodeEffect(Json)(claimed.stdout);
          const claim = yield* Schema.decodeUnknownEffect(Claimed)(answer);
          expect(claim.reply.leaseUntil).toBeGreaterThan(0);

          const lost = yield* board('reviewer', [
            'claim-task',
            '--thread-id',
            't-1',
          ]);
          expect(lost.code).toBe(1);
          expect(lost.stdout).toBe('');
          const refusal = yield* Schema.decodeEffect(Json)(lost.stderr);
          expect(refusal).toMatchObject({
            _tag: 'AlreadyClaimed',
            by: 'fixer',
          });
        }),
      60_000,
    );
  });
});
