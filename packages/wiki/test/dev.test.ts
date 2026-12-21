import { createServer } from 'node:net';

import { assert, describe, it } from '@effect/vitest';
import {
  Effect,
  FileSystem,
  Layer,
  Path,
  Predicate,
  Schedule,
  String,
} from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';

import { devSite } from '../src/vite.runtime.ts';
import { fixtureRepo, services } from './support.ts';

/** A port nothing listens on. */
const freePort = Effect.callback<number>((resume) => {
  const server = createServer();

  server.listen(0, () => {
    const address = server.address();

    const port = Predicate.hasProperty(address, 'port') ? address.port : 0;

    server.close(() => resume(Effect.succeed(port)));
  });
});

const fetchText = Effect.fnUntraced(function* (url: string) {
  const response = yield* HttpClient.get(url);
  const text = yield* response.text;

  return { status: response.status, text };
});

describe('wiki dev', () => {
  // Live: the retry waits on the real clock for the watcher.
  it.live(
    'serves the pages, /llms.txt and the index, and shows a saved page',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const root = yield* fixtureRepo;
        const port = yield* freePort;
        const origin = `http://localhost:${port}`;

        yield* devSite({ root, boardUrl: undefined, port });

        const first = yield* fetchText(`${origin}/setup`);

        assert.strictEqual(first.status, 200);
        assert.include(first.text, 'Clone the repo.');

        const scaling = yield* fetchText(`${origin}/training/scaling`);

        assert.include(scaling.text, 'Run main-1v1');

        const missing = yield* fetchText(`${origin}/nope`);

        assert.strictEqual(missing.status, 404);

        const catalog = yield* fetchText(`${origin}/llms.txt`);

        const committed = yield* fs.readFileString(
          path.join(root, 'wiki/llms.txt'),
        );

        assert.strictEqual(catalog.text, committed);

        const index = yield* fetchText(`${origin}/search.json`);

        assert.include(index.text, '"address":"/setup/"');

        const file = path.join(root, 'wiki/setup.md');
        const source = yield* fs.readFileString(file);

        yield* fs.writeFileString(
          file,
          String.replace('Clone the repo.', 'Fork the repo.')(source),
        );

        // The watcher sees the save a moment later.
        const updated = yield* fetchText(`${origin}/setup`).pipe(
          Effect.filterOrFail((page) =>
            String.includes('Fork the repo.')(page.text),
          ),
          Effect.retry({ schedule: Schedule.spaced('100 millis'), times: 50 }),
        );

        assert.notInclude(updated.text, 'Clone the repo.');
      }).pipe(
        Effect.scoped,
        Effect.provide(Layer.merge(services('.'), FetchHttpClient.layer)),
      ),
    60_000,
  );
});
