import {
  Array,
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Predicate,
  Record,
  Result,
  Schema,
  String,
} from 'effect';
import { Markdown } from 'effect/ui/html';
import {
  type BundledLanguage,
  bundledLanguages,
  createHighlighter,
} from 'shiki';

import { codeKey, type Diagrams, type Highlighted } from '../site/src/data.ts';
import type { SearchEntry } from '../site/src/search.ts';
import { DIAGRAM_LANGUAGE, fenceOf } from './code.ts';
import { diagramOf } from './diagrams.ts';
import { Git } from './git.ts';
import {
  fileOf,
  headingsOf,
  labelOf,
  navigationOf,
  nodesOf,
  type Page,
  parsePage,
  WIKI_DIR,
} from './pages.ts';
import { loadWiki } from './wiki.ts';

/** Every page's metadata, the sidebar and a loader per page. */
export const SITE_MODULE = 'virtual:wiki/site';

/** The host's `wiki/wiki.config.ts`, or an empty config. */
export const CONFIG_MODULE = 'virtual:wiki/config';

/** One page's document and highlighted code: this prefix, then its address. */
export const PAGE_MODULE = 'virtual:wiki/page';

/** The build's search index, fetched by the browser on its first search. */
export const SEARCH_FILE = 'search.json';

const THEMES = { light: 'night-owl-light', dark: 'night-owl' } as const;

const Json = Schema.fromJsonString(Schema.Unknown);

/** What the site serves: the host's pages and the built-in guide. */
export interface Site {
  readonly pages: ReadonlyArray<Page>;
  readonly guide: Page;
  /** The date of each page's last commit, by its file from the repo root. */
  readonly updated: Readonly<Record<string, string>>;
}

const LANGUAGES: Record.ReadonlyRecord<string, unknown> = bundledLanguages;

const isLanguage = (language: string): language is BundledLanguage =>
  Record.has(LANGUAGES, language);

/** Shiki, loading each language the first time a page uses it. */
export class Highlighter extends Context.Service<
  Highlighter,
  {
    /** Each code block's tokens, for the languages Shiki knows. */
    readonly highlight: (page: Page) => Effect.Effect<Highlighted>;
  }
>()('shoemaker-wiki/site/Highlighter') {}

export const layerHighlighter = Layer.effect(
  Highlighter,
  Effect.gen(function* () {
    const shiki = yield* Effect.promise(() =>
      createHighlighter({ themes: [THEMES.light, THEMES.dark], langs: [] }),
    );

    const highlight = Effect.fnUntraced(function* (page: Page) {
      const blocks = Array.flatMap(nodesOf(page.document), (node) => {
        if (!Predicate.isTagged(node, 'CodeBlock')) return [];

        const fence = fenceOf(
          Option.getOrElse(node.language, () => ''),
          Option.getOrElse(node.meta, () => ''),
          node.value,
        );

        return Result.isSuccess(fence) && isLanguage(fence.success.language)
          ? [{ language: fence.success.language, value: fence.success.code }]
          : [];
      });

      const languages = Array.dedupe(
        Array.map(blocks, ({ language }) => language),
      );

      yield* Effect.promise(() => shiki.loadLanguage(...languages));

      return Record.fromEntries(
        Array.map(blocks, ({ language, value }) => [
          codeKey(language, value),
          Array.map(
            shiki.codeToTokens(value, {
              lang: language,
              themes: THEMES,
              // Each token's colors as `--shiki-light` and `--shiki-dark`,
              // which the theme picks between.
              defaultColor: false,
            }).tokens,
            (line) =>
              Array.map(line, (token) => ({
                content: token.content,
                style: Record.map(token.htmlStyle ?? {}, globalThis.String),
              })),
          ),
        ]),
      );
    });

    return { highlight };
  }),
);

/**
 * The host's pages and the guide, whose source the package ships, with the
 * date each page last changed in git. Outside a git repo no page has one.
 */
export const loadSite = Effect.fnUntraced(function* (
  root: string,
  guideFile: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const git = yield* Git;
  const wiki = yield* loadWiki(root);
  const source = yield* fs.readFileString(guideFile);

  // Under `wiki/` so it is served at `/wiki/guide/`, out of every group.
  const { page } = parsePage(`${WIKI_DIR}/guide.md`, source, wiki.config);

  const updated = yield* git
    .lastChanged(WIKI_DIR)
    .pipe(Effect.orElseSucceed(() => ({})));

  return { pages: wiki.pages, guide: page, updated } satisfies Site;
});

const allOf = (site: Site) => [...site.pages, site.guide];

/** `virtual:wiki/site`: what every page knows without loading the others. */
export const siteModuleOf = Effect.fnUntraced(function* (
  site: Site,
  boardUrl: string | undefined,
) {
  const home = Array.findFirst(site.pages, (page) => page.address === '/');

  const data = {
    title: Option.match(home, {
      onNone: () => 'Wiki',
      onSome: (page) => page.frontmatter.title,
    }),
    description: Option.match(home, {
      onNone: () => '',
      onSome: (page) => page.frontmatter.description,
    }),
    pages: Array.map(allOf(site), (page) => ({
      address: page.address,
      path: page.path,
      title: page.frontmatter.title,
      description: page.frontmatter.description,
      headings: headingsOf(page.document),
      updated: site.updated[fileOf(page)] ?? null,
    })),
    navigation: Array.map(navigationOf(site.pages), (group) => ({
      label: group.label,
      pages: Array.map(group.pages, (page) => ({
        address: page.address,
        label: labelOf(page),
      })),
    })),
    boardUrl: boardUrl ?? null,
  };

  const loaders = yield* Effect.forEach(
    allOf(site),
    (page) =>
      Effect.map(
        Effect.all(
          [
            Schema.encodeEffect(Json)(page.address),
            Schema.encodeEffect(Json)(`${PAGE_MODULE}${page.address}`),
          ],
          { concurrency: 1 },
        ),
        ([address, module]) => `  ${address}: () => import(${module}),`,
      ),
    { concurrency: 1 },
  );

  const json = yield* Schema.encodeEffect(Json)(data);

  return Array.join(
    [
      'const loaders = {',
      ...loaders,
      '};',
      `const data = ${json};`,
      'export const site = {',
      '  ...data,',
      '  boardUrl: data.boardUrl ?? undefined,',
      '  load: (address) =>',
      '    Object.hasOwn(loaders, address) ? loaders[address]() : undefined,',
      '};',
      '',
    ],
    '\n',
  );
});

/** Each ```` ```mermaid ```` fence's diagram, by `codeKey`. */
const diagramsOf = (page: Page): Diagrams => {
  const fences = Array.flatMap(nodesOf(page.document), (node) =>
    Predicate.isTagged(node, 'CodeBlock') &&
    Option.contains(node.language, DIAGRAM_LANGUAGE)
      ? [node.value]
      : [],
  );

  return Record.fromEntries(
    Array.flatMap(fences, (source, index) => {
      const diagram = diagramOf(source, `diagram-${index}`);

      // `wiki check` reports a diagram that doesn't render; the page shows
      // its source instead.
      return Result.isSuccess(diagram)
        ? [[codeKey(DIAGRAM_LANGUAGE, source), diagram.success] as const]
        : [];
    }),
  );
};

/** A page's module: its encoded document, highlighted code and diagrams. */
export const pageModuleOf = Effect.fnUntraced(function* (page: Page) {
  const highlighter = yield* Highlighter;
  const highlighted = yield* highlighter.highlight(page);

  const document = yield* Schema.encodeEffect(Json)(
    Markdown.encodeDocument(page.document),
  );

  const tokens = yield* Schema.encodeEffect(Json)(highlighted);
  const diagrams = yield* Schema.encodeEffect(Json)(diagramsOf(page));

  return `export default ${document};\nexport const highlighted = ${tokens};\nexport const diagrams = ${diagrams};\n`;
});

const searchEntryOf = (page: Page): SearchEntry => ({
  address: page.address,
  title: page.frontmatter.title,
  headings: Array.map(headingsOf(page.document), ({ text, slug }) => ({
    text,
    slug,
  })),
  text: String.replaceAll(
    /\s+/gu,
    ' ',
  )(
    Array.join(
      Array.flatMap(nodesOf(page.document), (node) =>
        Predicate.isTagged(node, 'Text') ||
        Predicate.isTagged(node, 'InlineCode')
          ? [node.value]
          : [],
      ),
      ' ',
    ),
  ),
});

/** The search index: every page's title, headings and text. */
export const searchIndexOf = (site: Site) =>
  Schema.encodeEffect(Json)(Array.map(allOf(site), searchEntryOf));

/** `virtual:wiki/config`: the host's config, or none. */
export const configModuleOf = (configFile: Option.Option<string>) =>
  Option.match(configFile, {
    onNone: () => Effect.succeed('export default {};\n'),
    onSome: (file) =>
      Effect.map(
        Schema.encodeEffect(Json)(file),
        (name) => `export { default } from ${name};\n`,
      ),
  });
