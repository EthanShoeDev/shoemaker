import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';

import { Board } from '../domain/src/board.model.ts';
import { Thread } from '../domain/src/thread/thread.aggregate.ts';
import { BoardWorker } from '../server/src/board-worker.ts';

const source = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.readFileString(`${import.meta.dirname}/../${file}`);
});

// Alchemy keys a stage's state, and the board's Durable Objects with it, by
// these names: renaming one deploys an empty board next to the old one.
describe('the names a deployed board is stored under', () => {
  it('the model and its aggregate', () => {
    expect(Board.modelName).toBe('Board');
    expect(Thread.aggregateName).toBe('Thread');
  });

  it.effect('the resources Board declares', () =>
    Effect.gen(function* () {
      expect(BoardWorker.LogicalId).toBe('BoardWorker');
      const board = yield* source('src/alchemy.ts');
      expect(board).toContain("Cloudflare.Worker('BoardApp'");
      expect(board).toContain("boardToken = Alchemy.Random('BoardToken')");
      // The Worker reads the token the stack declares, by the same id.
      const session = yield* source('server/src/session.ts');
      expect(session).toContain("Alchemy.Random('BoardToken')");
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});
