import {
  Array,
  Effect,
  FileSystem,
  Option,
  Order,
  Path,
  Predicate,
  Schema,
  String,
} from 'effect';

import { checkBlocks } from './blocks.ts';
import { CATALOG_FILE, catalogOf } from './catalog.ts';
import { clashesOf, isHexColor, type WikiConfig } from './config.ts';
import { Git } from './git.ts';
import { checkLinks } from './links.ts';
import {
  isHome,
  type Page,
  parsePage,
  type Problem,
  WIKI_DIR,
} from './pages.ts';
import { checkProse } from './prose.ts';
import { checkSources } from './sources.ts';
import { checkMarkers } from './status.ts';

/** A host's directives and phrases: `wiki/wiki.config.ts`. */
export const CONFIG_FILE = `${WIKI_DIR}/wiki.config.ts`;

/** `wiki/wiki.config.ts` failed to load. */
export class WikiConfigError extends Schema.TaggedError<
  WikiConfigError,
  { readonly brand: unique symbol }
>()('shoemaker-wiki/wiki/WikiConfigError', {
  file: Schema.String,
  reason: Schema.String,
}) {
  override get message() {
    return `${this.file}: ${this.reason}`;
  }
}

const isWikiConfig = (value: unknown): value is WikiConfig =>
  Predicate.isObject(value) &&
  (!Predicate.hasProperty(value, 'bannedPhrases') ||
    Array.isArray(value.bannedPhrases));

/** The host's config, or none when the repo has no `wiki/wiki.config.ts`. */
export const loadConfig = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(root, CONFIG_FILE);

  if (!(yield* fs.exists(file))) return {};

  const loaded: unknown = yield* Effect.tryPromise({
    // dynamic-import -- the host's config is a file found at run time
    try: () => import(file),
    catch: (cause) =>
      WikiConfigError.make({
        file: CONFIG_FILE,
        reason: globalThis.String(cause),
      }),
  });

  const config = Predicate.hasProperty(loaded, 'default')
    ? loaded.default
    : undefined;

  if (!isWikiConfig(config))
    return yield* WikiConfigError.make({
      file: CONFIG_FILE,
      reason: 'Its default export must be `defineWiki({ ... })`.',
    });

  return config;
});

/** Every page under `wiki/`, parsed, in path order, and what parsing found. */
export const loadWiki = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* loadConfig(root);
  const dir = path.join(root, WIKI_DIR);

  const found = yield* fs.glob('**/*.md', { root: dir });
  const files = Array.sort(found, String.Order);

  const parsed = yield* Effect.forEach(
    files,
    (file) =>
      Effect.map(fs.readFileString(path.join(dir, file)), (source) =>
        parsePage(file, source, config),
      ),
    { concurrency: 8 },
  );

  const pages: ReadonlyArray<Page> = Array.map(parsed, ({ page }) => page);

  const clashes = Array.map(clashesOf(config), (name): Problem => ({
    file: CONFIG_FILE,
    line: undefined,
    message: `"${name}" is a standard directive; give the host's another name.`,
  }));

  const accent = config.theme?.accent;

  const theme: ReadonlyArray<Problem> =
    accent === undefined || isHexColor(accent)
      ? []
      : [
          {
            file: CONFIG_FILE,
            line: undefined,
            message: `The accent "${accent}" is not a hex color such as \`#7c3aed\`.`,
          },
        ];

  const home: ReadonlyArray<Problem> = Array.some(pages, isHome)
    ? []
    : [
        {
          file: `${WIKI_DIR}/index.md`,
          line: undefined,
          message: 'The wiki has no home page.',
        },
      ];

  return {
    config,
    pages,
    problems: [
      ...Array.flatMap(parsed, ({ problems }) => problems),
      ...clashes,
      ...theme,
      ...home,
    ],
  };
});

const problemOrder = Order.combine(
  Order.mapInput(Order.String, (problem: Problem) => problem.file),
  Order.mapInput(Order.Number, (problem: Problem) => problem.line ?? 0),
);

/** `file:line: message`, as editors link it. */
export const formatProblem = ({ file, line, message }: Problem) =>
  line === undefined ? `${file}: ${message}` : `${file}:${line}: ${message}`;

/**
 * Everything `wiki check` finds: parse problems, broken links, unknown
 * states, process talk, stale sources and a drifted catalog. It reads only
 * the repo's files and git, never the network.
 */
export const checkWiki = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const git = yield* Git;
  const wiki = yield* loadWiki(root);
  const tracked = yield* git.tracked;
  const catalogFile = path.join(root, CATALOG_FILE);

  const hasCatalog = yield* fs.exists(catalogFile);

  const catalog = hasCatalog
    ? yield* Effect.asSome(fs.readFileString(catalogFile))
    : Option.none<string>();

  const drift: ReadonlyArray<Problem> = Option.contains(
    catalog,
    catalogOf(wiki.pages),
  )
    ? []
    : [
        {
          file: CATALOG_FILE,
          line: undefined,
          message:
            'The catalog is out of date with the pages. Regenerate it with `wiki catalog` (`bun run wiki:catalog`).',
        },
      ];

  const stale = yield* checkSources(wiki.pages, tracked);

  const problems = [
    ...wiki.problems,
    ...checkLinks(wiki.pages, tracked),
    ...checkBlocks(wiki.pages),
    ...checkMarkers(wiki.pages),
    ...checkProse(wiki.pages, wiki.config.bannedPhrases ?? []),
    ...stale,
    ...drift,
  ];

  return Array.sort(problems, problemOrder);
});

/** Writes `wiki/llms.txt` from the pages. */
export const writeCatalog = Effect.fnUntraced(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const wiki = yield* loadWiki(root);

  yield* fs.writeFileString(
    path.join(root, CATALOG_FILE),
    catalogOf(wiki.pages),
  );

  return wiki.pages.length;
});
