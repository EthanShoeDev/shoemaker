// The board in a host's Alchemy stack: `yield* Board()`.
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import * as Effect from 'effect/Effect';

import BoardWorker from '../server/src/BoardWorker.ts';

/**
 * The app's Worker, and the app it serves, built into `dist/web` when the
 * package is packed. Both sit next to this file in the package, so a host
 * builds nothing.
 */
const APP_WORKER = new URL('../web/src/worker.ts', import.meta.url).href;
const APP_ASSETS = decodeURIComponent(
  new URL('../dist/web', import.meta.url).pathname,
);

export interface BoardProps {
  /** The web app's custom domain. Without one it is served on `workers.dev`. */
  readonly domain?: Cloudflare.WorkerProps['domain'];
}

/**
 * The board, its web app and its token, in the host's stack.
 *
 * Alchemy keys state, and the board's Durable Objects with it, by logical
 * id: `BoardWorker`, `BoardApp` and `BoardToken` are the example's, so a
 * project that ran its own copy keeps its threads. Never rename them.
 */
export const Board = Effect.fn('Board')(function* (props: BoardProps = {}) {
  const board = yield* BoardWorker;
  const app = yield* Cloudflare.Worker('BoardApp', {
    main: APP_WORKER,
    assets: {
      directory: APP_ASSETS,
      // The app reaches the board on its own origin, so its cookies are
      // first-party.
      runWorkerFirst: ['/api', '/api/*'],
      notFoundHandling: 'single-page-application',
    },
    env: { BOARD: board },
    ...(props.domain === undefined ? {} : { domain: props.domain }),
  });
  // The token BoardWorker's Session checks, declared once there.
  const token = yield* Alchemy.Random('BoardToken');
  return { url: board.url, appUrl: app.url, token: token.text };
});
