// The board in a host's Alchemy stack: `yield* Board()`, or its parts one by
// one.
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import { Effect } from 'effect';

import BoardWorkerLive, { BoardWorker } from '../server/src/board-worker.ts';

export {
  default as BoardWorkerLive,
  BoardWorker,
} from '../server/src/board-worker.ts';

/**
 * The app's Worker, and the app it serves, built into `dist/web` when the
 * package is packed. Both sit next to this file in the package, so a host
 * builds nothing.
 */
const APP_WORKER = new URL('../web/src/worker.ts', import.meta.url).href;

const APP_ASSETS = decodeURIComponent(
  new URL('../dist/web', import.meta.url).pathname,
);

/**
 * The token the board's `Session` checks: anyone holding it may act on the
 * board. The Worker reads it by the same id (`BoardTokenLive`), and so does a
 * host Worker's `BoardClient.layerBinding`.
 */
export const boardToken = Alchemy.Random('BoardToken');

export interface BoardProps {
  /** The web app's custom domain. Without one it is served on `workers.dev`. */
  readonly domain?: Cloudflare.WorkerProps['domain'];
}

/**
 * The web app's Worker, with the board bound as `BOARD`. It needs
 * `BoardWorkerLive` provided, as `Board` does.
 */
export const BoardApp = Effect.fn('BoardApp')(function* (
  props: BoardProps = {},
) {
  const board = yield* BoardWorker;

  const app = {
    main: APP_WORKER,
    assets: {
      directory: APP_ASSETS,
      // The app reaches the board on its own origin, so its cookies are
      // first-party.
      runWorkerFirst: ['/api', '/api/*'],
      notFoundHandling: 'single-page-application' as const,
    },
    env: { BOARD: board },
  };

  const served =
    props.domain === undefined ? app : { ...app, domain: props.domain };

  return yield* Cloudflare.Worker('BoardApp', served);
});

/**
 * The board, its web app and its token, in the host's stack.
 *
 * Alchemy keys state, and the board's Durable Objects with it, by logical
 * id: `BoardWorker`, `BoardApp` and `BoardToken` are the example's, so a
 * project that ran its own copy keeps its threads. Never rename them.
 */
export const Board = Effect.fn('Board')(function* (props: BoardProps = {}) {
  return yield* Effect.gen(function* () {
    const board = yield* BoardWorker;
    const app = yield* BoardApp(props);
    const token = yield* boardToken;

    return { url: board.url, appUrl: app.url, token: token.text };
  }).pipe(
    // oxlint-disable-next-line effecttsgo/strict-effect-provide -- Board is where the board Worker's implementation enters the host's stack
    Effect.provide(BoardWorkerLive),
  );
});
