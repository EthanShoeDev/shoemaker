import {
  Array,
  Config,
  Console,
  DateTime,
  Duration,
  Effect,
  FileSystem,
  Option,
  Path,
  Runtime,
  Schema,
  String,
} from 'effect';
import { Argument, Command, Flag } from 'effect/cli';

import { Git, layerGit } from './git.ts';
import { fileOf, type Page, WIKI_DIR } from './pages.ts';
import { markersByState } from './status.ts';
import { buildSite, devSite } from './vite.runtime.ts';
import { checkWiki, formatProblem, loadWiki, writeCatalog } from './wiki.ts';

/** A failure already explained on the terminal: exit 1 without a stack. */
export class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()('shoemaker-wiki/cli/CommandFailed', { message: Schema.String }) {
  override readonly [Runtime.errorReported]: boolean = false;
}

const fail = (message: string) => Effect.fail(CommandFailed.make({ message }));

const cwdFlag = Flag.Directory('cwd').pipe(
  Flag.withDescription(
    'The folder that holds wiki/ (defaults to the current one)',
  ),
  Flag.withDefault('.'),
);

const rootOf = Effect.fnUntraced(function* (cwd: string) {
  const path = yield* Path.Path;

  return path.resolve(cwd);
});

const withGit = <A, E, R>(root: string, effect: Effect.Effect<A, E, R>) =>
  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- each command reads the repo at its own --cwd
  Effect.provide(effect, layerGit(root));

const checkCommand = Command.make(
  'check',
  { cwd: cwdFlag },
  Effect.fnUntraced(function* ({ cwd }) {
    const root = yield* rootOf(cwd);
    const problems = yield* withGit(root, checkWiki(root));

    if (problems.length === 0) return yield* Console.log('wiki: no problems');

    yield* Console.error(Array.join(Array.map(problems, formatProblem), '\n'));

    return yield* fail(`wiki: ${problems.length} problem(s)`);
  }),
).pipe(
  Command.withDescription(
    'Check every page: frontmatter, directives, links, statuses, prose, sources and the catalog',
  ),
);

const catalogCommand = Command.make(
  'catalog',
  { cwd: cwdFlag },
  Effect.fnUntraced(function* ({ cwd }) {
    const root = yield* rootOf(cwd);
    const count = yield* writeCatalog(root);

    yield* Console.log(`wiki: wrote ${WIKI_DIR}/llms.txt (${count} pages)`);
  }),
).pipe(Command.withDescription('Write wiki/llms.txt from the pages'));

/**
 * The page's text with `verified` set to `commit`: the field's line is
 * rewritten, or added at the end of the frontmatter, and nothing else moves.
 */
export const withVerified = (source: string, commit: string) => {
  const lines = String.split(source, '\n');

  const fence = (line: string | undefined) =>
    line !== undefined && String.trimEnd(line) === '---';

  if (!fence(lines[0])) return Option.none();
  const end = Array.findFirstIndex(lines, (line, i) => i > 0 && fence(line));

  if (Option.isNone(end)) return Option.none();
  const ending = String.endsWith('\r')(lines[0] ?? '') ? '\r' : '';
  const field = `verified: ${commit}${ending}`;

  const existing = Array.findFirstIndex(
    lines,
    (line, i) => i > 0 && i < end.value && String.startsWith('verified:')(line),
  );

  const updated = Option.match(existing, {
    onNone: () => Array.insertAt(lines, end.value, field),
    onSome: (index) => Array.replace(lines, index, field),
  });

  return Option.map(updated, Array.join('\n'));
};

const findPage = (pages: ReadonlyArray<Page>, name: string) =>
  Array.findFirst(pages, (page) =>
    String.startsWith('/')(name)
      ? page.address === (String.endsWith('/')(name) ? name : `${name}/`)
      : fileOf(page) === name || page.path === name,
  );

const verifyCommand = Command.make(
  'verify',
  {
    page: Argument.String('page').pipe(
      Argument.withDescription(
        'The page: its file (wiki/map.md) or its address (/map/)',
      ),
    ),
    cwd: cwdFlag,
  },
  Effect.fnUntraced(function* ({ page: name, cwd }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* rootOf(cwd);
    const wiki = yield* loadWiki(root);
    const found = findPage(wiki.pages, name);

    if (Option.isNone(found)) return yield* fail(`wiki: no page ${name}`);
    const page = found.value;

    const head = yield* withGit(
      root,
      Effect.gen(function* () {
        const git = yield* Git;

        return yield* git.head;
      }),
    );

    const updated = withVerified(page.source, head);

    if (Option.isNone(updated))
      return yield* fail(`wiki: ${fileOf(page)} has no frontmatter`);

    yield* fs.writeFileString(path.join(root, fileOf(page)), updated.value);
    yield* Console.log(`wiki: ${fileOf(page)} verified at ${head}`);
  }),
).pipe(
  Command.withDescription(
    "Set a page's `verified` to the current commit, after reading what changed in its sources",
  ),
);

const DAY = 24 * 60 * 60 * 1000;

const statusCommand = Command.make(
  'status',
  { cwd: cwdFlag },
  Effect.fnUntraced(function* ({ cwd }) {
    const root = yield* rootOf(cwd);
    const wiki = yield* loadWiki(root);
    const now = yield* DateTime.now;
    const groups = markersByState(wiki.pages);

    if (groups.length === 0)
      return yield* Console.log('wiki: no status markers');

    const lines = Array.flatMap(groups, ({ state, markers }) => [
      state,
      ...Array.map(markers, (marker) => {
        const age = DateTime.make(marker.date).pipe(
          Option.map((date) => DateTime.distance(date, now)),
          Option.match({
            onNone: () => '',
            onSome: (distance) =>
              ` (${Math.floor(Duration.toMillis(distance) / DAY)} days)`,
          }),
        );

        const heading = Option.match(marker.heading, {
          onNone: () => '',
          onSome: (text) => ` · ${text}`,
        });

        return `  ${marker.date}${age}  ${marker.address}${heading}  ${marker.file}:${marker.line}`;
      }),
    ]);

    yield* Console.log(Array.join(lines, '\n'));
  }),
).pipe(
  Command.withDescription(
    'List every status marker by state, with its page, heading and date',
  ),
);

// Thread references link into the board app when its URL is known. A
// deploy passes an empty value while the board app has no URL yet.
const boardUrl = Config.schema(
  Schema.Union([Schema.Literal(''), Schema.URLFromString]),
  'BOARD_APP_URL',
).pipe(
  Config.withDefault(''),
  Config.map((url) =>
    url === '' ? undefined : String.replace(/\/+$/u, '')(url.href),
  ),
);

const devCommand = Command.make(
  'dev',
  {
    cwd: cwdFlag,
    port: Flag.Int('port').pipe(
      Flag.withDescription('The port to serve on'),
      Flag.withDefault(4321),
    ),
  },
  Effect.fnUntraced(function* ({ cwd, port }) {
    const root = yield* rootOf(cwd);
    const board = yield* boardUrl;

    return yield* Effect.scoped(
      Effect.gen(function* () {
        const server = yield* devSite({ root, boardUrl: board, port });

        const url =
          server.resolvedUrls?.local[0] ?? `http://localhost:${port}/`;

        yield* Console.log(`wiki: serving ${url}`);

        return yield* Effect.never;
      }),
    );
  }),
).pipe(
  Command.withDescription(
    'Serve the site, reloading when a page under wiki/ changes',
  ),
);

const buildCommand = Command.make(
  'build',
  {
    cwd: cwdFlag,
    out: Flag.String('out').pipe(
      Flag.withDescription(
        'Where the built site goes, relative to --cwd (defaults to dist/wiki)',
      ),
      Flag.withDefault('dist/wiki'),
    ),
  },
  Effect.fnUntraced(function* ({ cwd, out }) {
    const path = yield* Path.Path;
    const root = yield* rootOf(cwd);
    const board = yield* boardUrl;
    const outDir = path.resolve(root, out);

    yield* buildSite({ root, boardUrl: board, outDir });
    yield* Console.log(`wiki: built ${path.relative(root, outDir)}`);
  }),
).pipe(
  Command.withDescription(
    'Prerender every page, /llms.txt and the search index to static files',
  ),
);

export const wiki = Command.make('wiki').pipe(
  Command.withDescription(
    'Check, catalog, verify, serve and build the pages under wiki/',
  ),
  Command.withSubcommands([
    checkCommand,
    devCommand,
    buildCommand,
    catalogCommand,
    verifyCommand,
    statusCommand,
  ]),
);
