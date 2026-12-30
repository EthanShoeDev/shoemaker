import tailwindcss from '@tailwindcss/vite';
import {
  Array,
  Effect,
  FileSystem,
  Option,
  Path,
  type PlatformError,
  Record,
  type Schema,
  String,
} from 'effect';
import * as HtmlServerVite from 'effect/ui/html/HtmlServerVite';
import {
  createBuilder,
  createServer,
  type InlineConfig,
  type Plugin,
  type ViteDevServer,
} from 'vite';

import { CATALOG_FILE } from './catalog.ts';
import { Git, layerGit } from './git.ts';
import { WIKI_DIR } from './pages.ts';
import {
  CONFIG_MODULE,
  configModuleOf,
  Highlighter,
  layerHighlighter,
  loadSite,
  PAGE_MODULE,
  pageModuleOf,
  SEARCH_FILE,
  type Site,
  SITE_MODULE,
  siteModuleOf,
  searchIndexOf,
} from './site.ts';
import { CONFIG_FILE } from './wiki.ts';

export interface SiteOptions {
  /** The repo that holds `wiki/`. */
  readonly root: string;
  /** The board app's URL, when known: thread references link into it. */
  readonly boardUrl: string | undefined;
}

/**
 * The Vite plugin that gives the site its pages: `virtual:wiki/site`, one
 * module per page and the host's `wiki.config.ts`. It serves and emits
 * `/llms.txt` and the search index, and in dev reloads when a page changes.
 */
const wikiSite = Effect.fnUntraced(function* (
  options: SiteOptions & { readonly guideFile: string },
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const highlighter = yield* Highlighter;
  const git = yield* Git;
  const context = yield* Effect.context<FileSystem.FileSystem | Path.Path>();

  const run = <A, E>(
    effect: Effect.Effect<
      A,
      E,
      FileSystem.FileSystem | Path.Path | Highlighter | Git
    >,
  ) =>
    Effect.runPromiseWith(context)(
      effect.pipe(
        Effect.provideService(Highlighter, highlighter),
        Effect.provideService(Git, git),
      ),
    );

  const wikiDir = path.join(options.root, WIKI_DIR);
  const configFile = path.join(options.root, CONFIG_FILE);
  const catalogFile = path.join(options.root, CATALOG_FILE);
  const hasConfig = yield* fs.exists(configFile);
  const hostConfig = hasConfig ? Option.some(configFile) : Option.none();

  const stylesFile = path.join(
    path.dirname(options.guideFile),
    'src/styles.css',
  );

  // Loaded on first use, and again after a page changes in dev.
  let loaded: Promise<Site> | undefined;

  const site = () => {
    loaded ??= run(loadSite(options.root, options.guideFile));

    return loaded;
  };

  const reload = (server: ViteDevServer) => {
    loaded = undefined;

    for (const environment of Record.values(server.environments)) {
      environment.moduleGraph.invalidateAll();
      environment.hot.send({ type: 'full-reload' });
    }
  };

  const moduleFor = (id: string) =>
    site().then((current) =>
      run(
        Effect.gen(function* () {
          if (id === CONFIG_MODULE)
            return hostConfig.pipe(configModuleOf, Option.some);

          if (id === SITE_MODULE)
            return yield* Effect.asSome(
              siteModuleOf(current, options.boardUrl),
            );

          const address = String.slice(PAGE_MODULE.length)(id);

          const page = Array.findFirst(
            [...current.pages, current.guide],
            (candidate) => candidate.address === address,
          );

          if (Option.isNone(page)) return Option.none<string>();

          return yield* Effect.asSome(pageModuleOf(page.value));
        }),
      ),
    );

  const plugin: Plugin = {
    name: 'shoemaker-wiki',
    // Before HtmlServerVite, whose middleware answers every other request.
    enforce: 'pre',
    resolveId(id) {
      if (
        id === SITE_MODULE ||
        id === CONFIG_MODULE ||
        String.startsWith(PAGE_MODULE)(id)
      )
        return `\0${id}`;

      return undefined;
    },
    load(id) {
      if (!String.startsWith('\0virtual:wiki/')(id)) return undefined;

      return moduleFor(String.slice(1)(id)).then(Option.getOrUndefined);
    },
    // Tailwind scans the site's own sources; the host's directive views in
    // `wiki/wiki.config.ts` may use its classes too.
    transform(code, id) {
      if (Option.isNone(hostConfig) || String.split(id, '?')[0] !== stylesFile)
        return undefined;

      const quoted = String.replaceAll(/['\\]/gu, '\\$&')(hostConfig.value);

      return `${code}\n@source '${quoted}';\n`;
    },
    configureServer(server) {
      server.watcher.add(wikiDir);

      server.watcher.on('all', (_event, file) => {
        if (
          String.startsWith(`${wikiDir}${path.sep}`)(file) &&
          (String.endsWith('.md')(file) || file === configFile)
        )
          reload(server);
      });

      server.middlewares.use((request, response, next) => {
        const served: Option.Option<{
          readonly type: string;
          readonly text: Effect.Effect<
            string,
            PlatformError.PlatformError | Schema.SchemaError
          >;
        }> =
          request.url === '/llms.txt'
            ? Option.some({
                type: 'text/plain; charset=utf-8',
                text: fs.readFileString(catalogFile),
              })
            : request.url === `/${SEARCH_FILE}`
              ? Option.some({
                  type: 'application/json',
                  text: Effect.flatMap(
                    Effect.promise(() => site()),
                    searchIndexOf,
                  ),
                })
              : Option.none();

        if (Option.isNone(served)) return next();

        void run(
          served.value.text.pipe(
            Effect.match({
              onFailure: next,
              onSuccess: (text) => {
                response.setHeader('content-type', served.value.type);
                response.end(text);
              },
            }),
          ),
        );
      });
    },
    generateBundle() {
      // The client build only: the server build's output isn't served.
      if (this.environment.name !== 'client') return undefined;

      const emit = (fileName: string, source: string) =>
        this.emitFile({ type: 'asset', fileName, source });

      return site()
        .then((current) =>
          run(
            Effect.all(
              [searchIndexOf(current), fs.readFileString(catalogFile)],
              { concurrency: 2 },
            ),
          ),
        )
        .then(([index, catalog]) => {
          emit(SEARCH_FILE, index);
          emit('llms.txt', catalog);
        });
    },
  };

  return plugin;
});

const viteConfig = Effect.fnUntraced(function* (
  options: SiteOptions,
  extra: InlineConfig,
) {
  const path = yield* Path.Path;
  // The package's site/: the Vite root, which holds index.html and guide.md.
  const root = yield* path.fromFileUrl(new URL('../site', import.meta.url));

  const plugin = yield* wikiSite({
    ...options,
    guideFile: path.join(root, 'guide.md'),
  });

  return {
    ...extra,
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    plugins: [
      plugin,
      tailwindcss(),
      HtmlServerVite.plugin({ entry: '/src/entry.server.ts' }),
    ],
    // The host's wiki.config.ts and the site must share one `effect`.
    resolve: { dedupe: ['effect'] },
    server: { ...extra.server, fs: { allow: [root, options.root] } },
  } satisfies InlineConfig;
});

/** Serves the site with Vite while the scope is open; a page edit reloads it. */
export const devSite = Effect.fnUntraced(
  function* (options: SiteOptions & { readonly port: number }) {
    const config = yield* viteConfig(options, {
      server: { port: options.port, strictPort: true },
    });

    return yield* Effect.acquireRelease(
      Effect.promise(() =>
        createServer(config).then((server) => server.listen()),
      ),
      (server) => Effect.promise(() => server.close()),
    );
  },
  (effect, options) =>
    effect.pipe(Effect.provide([layerHighlighter, layerGit(options.root)])),
);

/** Prerenders every page, the 404 page, `/llms.txt` and the index to `outDir`. */
export const buildSite = Effect.fnUntraced(
  function* (options: SiteOptions & { readonly outDir: string }) {
    const config = yield* viteConfig(options, {
      mode: 'production',
      build: {
        outDir: options.outDir,
        emptyOutDir: true,
        // The site's own client is about 560 kB, which a wiki's author can't
        // change; this still warns if it grows a lot.
        chunkSizeWarningLimit: 700,
      },
    });

    yield* Effect.promise(() =>
      createBuilder(config).then((builder) => builder.buildApp()),
    );
  },
  (effect, options) =>
    effect.pipe(Effect.provide([layerHighlighter, layerGit(options.root)])),
);
