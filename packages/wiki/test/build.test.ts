import { assert, describe, it } from '@effect/vitest';
import {
  Array,
  Effect,
  FileSystem,
  Option,
  Path,
  Record,
  Schema,
  String,
} from 'effect';

import { SearchIndex } from '../site/src/search.ts';
import { buildSite } from '../src/vite.runtime.ts';
import { fixtureRepo, services } from './support.ts';

/** A built page's markup with every script removed: what a reader without scripts gets. */
const withoutScripts = (html: string) =>
  String.replaceAll(/<script\b[\s\S]*?<\/script>/gu, '')(html);

const built = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fixtureRepo;
  const outDir = path.join(root, 'dist/wiki');

  yield* buildSite({ root, boardUrl: undefined, outDir });

  const read = (file: string) =>
    Effect.map(fs.readFileString(path.join(outDir, file)), withoutScripts);

  return { root, outDir, read };
});

describe('wiki build', () => {
  it.effect(
    'prerenders every page with its text, the 404 page, the guide, /llms.txt and the index',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { root, outDir, read } = yield* built;

        const pages = {
          'index.html': ['The fixture trains small models.'],
          'setup.html': [
            'Clone the repo.',
            'One runtime for scripts and tests.',
          ],
          'training.html': ['Training'],
          'training/scaling.html': ['on the main cluster', 'Run main-1v1'],
          'plans/caching.html': ['Shards are cached per run.'],
          'wiki/guide.html': ['Writing the wiki'],
          '404.html': ['Not found'],
        };

        yield* Effect.forEach(
          Record.toEntries(pages),
          ([file, texts]) =>
            Effect.map(read(file), (html) => {
              for (const text of texts) assert.include(html, text, file);
            }),
          { concurrency: 4 },
        );

        const catalog = yield* fs.readFileString(
          path.join(root, 'wiki/llms.txt'),
        );

        const served = yield* fs.readFileString(path.join(outDir, 'llms.txt'));

        assert.strictEqual(served, catalog);

        const json = yield* fs.readFileString(path.join(outDir, 'search.json'));

        const index = yield* Schema.decodeEffect(
          Schema.fromJsonString(SearchIndex),
        )(json);

        assert.include(
          Array.map(index, (entry) => entry.address),
          '/wiki/guide/',
        );
      }).pipe(Effect.scoped, Effect.provide(services('.'))),
    120_000,
  );

  it.effect(
    'highlights a ts fence at build time and leaves an unknown language plain',
    () =>
      Effect.gen(function* () {
        const { read } = yield* built;
        const html = yield* read('plans/caching.html');

        const start = Option.getOrElse(
          String.indexOf('data-language="ts"')(html),
          () => 0,
        );

        const ts = String.slice(start)(html);

        assert.match(
          ts,
          /^data-language="ts"><code><span class="line"><span style="color:#[0-9A-F]{6};--shiki-dark:#[0-9A-F]{6}">const<\/span>/u,
        );

        assert.include(
          html,
          '<pre class="code" data-language="cachefile"><code>runs/&lt;hash&gt;/shards</code></pre>',
        );
      }).pipe(Effect.scoped, Effect.provide(services('.'))),
    120_000,
  );

  it.effect(
    'renders a thread reference as a link when the board URL is known',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const root = yield* fixtureRepo;
        const outDir = path.join(root, 'dist/wiki');

        yield* buildSite({
          root,
          boardUrl: 'https://board.example.com',
          outDir,
        });

        const html = yield* fs.readFileString(
          path.join(outDir, 'training/scaling.html'),
        );

        assert.include(
          html,
          '<a class="thread" href="https://board.example.com/?thread=scale-runs">the scaling thread</a>',
        );

        assert.notInclude(html, '(<code>scale-runs</code>)');
      }).pipe(Effect.scoped, Effect.provide(services('.'))),
    120_000,
  );
});
