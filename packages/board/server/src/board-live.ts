import * as DomainCloudflare from '@alchemy.run/domain/Cloudflare';
import * as Layer from 'effect/Layer';

import { Board, BoardHandlers } from '../../domain/src/board.model.ts';
import { BoardTokenLive, SessionLive } from './session.ts';

/**
 * Everything the Worker serves: the Session middleware and the Board hosted
 * on Durable Objects. Swap `DomainCloudflare.layerDurableObjects()` for
 * `Domain.InMemory` and nothing else changes.
 */
export const BoardLive = SessionLive.pipe(
  Layer.provideMerge(BoardTokenLive),
  Layer.provideMerge(Board.layer(BoardHandlers)),
  Layer.provide(DomainCloudflare.layerDurableObjects()),
);
