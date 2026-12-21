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
import { commitAll, fixtureRepo, services } from './support.ts';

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
          /^data-language="ts"><code><span class="line[^"]*"><span class="[^"]*" style="--shiki-light:#[0-9A-F]{6};--shiki-dark:#[0-9A-F]{6}">const<\/span>/u,
        );

        assert.match(
          html,
          /data-language="cachefile"><code><span class="line[^"]*"><span class="[^"]*">runs\/&lt;hash&gt;\/shards<\/span>/u,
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
          'href="https://board.example.com/?thread=scale-runs"',
        );

        assert.include(html, 'the scaling thread</a>');

        assert.notInclude(html, '(<code>scale-runs</code>)');
      }).pipe(Effect.scoped, Effect.provide(services('.'))),
    120_000,
  );

  it.effect(
    'draws diagrams, sets the accent, dates the page and ships one stylesheet',
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const root = yield* fixtureRepo;
        const outDir = path.join(root, 'dist/wiki');
        const config = path.join(root, 'wiki/wiki.config.ts');

        const source = yield* fs.readFileString(config);

        yield* fs.writeFileString(
          config,
          String.replace(
            'export default defineWiki({',
            "export default defineWiki({\n  theme: { accent: '#7c3aed' },",
          )(source),
        );

        yield* fs.writeFileString(
          path.join(root, 'wiki/flow.md'),
          '---\ntitle: Flow\ndescription: How a run flows.\n---\n\n# Flow\n\n```mermaid\ngraph LR\n  Data --> Train\n```\n',
        );

        yield* commitAll(root, 'flow');
        yield* buildSite({ root, boardUrl: undefined, outDir });

        const html = yield* Effect.map(
          fs.readFileString(path.join(outDir, 'flow.html')),
          withoutScripts,
        );

        assert.match(html, /<figure[^>]*data-diagram(="")?><svg/u);
        assert.include(html, '>Train</text>');
        assert.notInclude(html, 'data-language="mermaid"');
        assert.include(html, ':root{--wiki-accent:#7c3aed}');
        assert.match(html, /Last updated: \d{1,2} [A-Z][a-z]+ \d{4}/u);
        assert.match(html, /<a [^>]*rel="(?:prev|next)"/u);

        const assets = yield* fs.readDirectory(path.join(outDir, 'assets'));
        const sheets = Array.filter(assets, String.endsWith('.css'));

        assert.lengthOf(sheets, 1);

        const css = yield* fs.readFileString(
          path.join(outDir, 'assets', sheets[0] ?? ''),
        );

        assert.include(css, '.prose');
        assert.include(css, '--wiki-accent');
        // The host's directive views are scanned for classes too.
        assert.include(css, '--host-chart');
      }).pipe(Effect.scoped, Effect.provide(services('.'))),
    120_000,
  );
});
