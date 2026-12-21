import { describe, it } from '@effect/vitest';
import { Array, Effect, String } from 'effect';
import { Component } from 'effect/ui';
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing';
import { Locator } from 'effect/ui/testing';

import { makeApp, PageNotFound } from '../site/src/app.ts';
import {
  ClearCopy,
  CopyCode,
  LoadPreferences,
  SavePreferences,
} from '../site/src/browser.ts';
import type { Diagrams, Highlighted } from '../site/src/data.ts';
import { codeKey } from '../site/src/data.ts';
import { AppMessage } from '../site/src/messages.ts';
import { SiteRoute } from '../site/src/routes.ts';
import type { WikiConfig } from '../src/config.ts';
import type { Page } from '../src/pages.ts';
import { hostConfig, loadedOf, pageOf, siteOf } from './site-support.ts';

const home = pageOf(
  'index.md',
  '---\ntitle: Fixture project\ndescription: A small wiki.\n---\n\n# Fixture project\n\nStart with [setup](/setup/#install) or [the config](../package.json).\n',
);

const sourceOf = (title: string, body: string) =>
  `---\ntitle: ${title}\ndescription: A page.\n---\n\n${body}\n`;

const training = pageOf(
  'training/index.md',
  sourceOf(
    'Training',
    '# Training\n\n## Runs\n\nText.\n\n### Small runs\n\nMore.',
  ),
);

const NO_PREFERENCES = AppMessage.LoadedPreferences({
  theme: 'auto',
  tabs: {},
});

/** A scene of the site at `page`, with the page loaded. */
const sceneOf = (
  page: Page,
  options: {
    readonly config?: WikiConfig;
    readonly boardUrl?: string;
    readonly highlighted?: Highlighted;
    readonly diagrams?: Diagrams;
    readonly updated?: Readonly<Record<string, string>>;
    readonly preferences?: AppMessage;
  } = {},
) => {
  const { AppNoDeps } = makeApp(
    siteOf(
      Array.dedupeWith(
        [home, training, page],
        (a, b) => a.address === b.address,
      ),
      {
        boardUrl: options.boardUrl,
        updated: options.updated ?? {},
      },
    ),
    options.config ?? {},
  );

  const route =
    page.address === '/'
      ? SiteRoute.Home()
      : SiteRoute.Page({ params: { '*': String.slice(1, -1)(page.address) } });

  return Effect.map(HtmlScene.make(AppNoDeps, { route }), (scene) =>
    scene
      .resolve(LoadPreferences, options.preferences ?? NO_PREFERENCES)
      .loaded('page', loadedOf(page, options.highlighted, options.diagrams)),
  );
};

const directivePage = (body: string) =>
  pageOf(
    'guide-test.md',
    sourceOf('Directives', `# Directives\n\n${body}`),
    hostConfig,
  );

const inPage = (locator: Locator.Locator) =>
  Locator.inside(Locator.tag('article'), locator);

describe('the layout', () => {
  it.effect('shows the groups, the page, its contents and the footer', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(training, {
        updated: { 'training/index.md': '2026-11-30' },
      });

      const contents = HtmlLocator.role('navigation', { name: 'On this page' });

      scene
        .expect(HtmlLocator.role('navigation', { name: 'Pages' }))
        .toHaveText(/Training/u)
        .expect(
          Locator.inside(
            HtmlLocator.role('navigation', { name: 'Pages' }),
            HtmlLocator.role('link', { name: 'Training' }),
          ),
        )
        .toHaveAttribute('aria-current', 'page')
        .expect(HtmlLocator.role('heading', { name: 'Training', level: 1 }))
        .toExist()
        .expect(contents)
        .toHaveText('On this pageRunsSmall runs')
        .expect(
          Locator.inside(
            contents,
            HtmlLocator.role('link', { name: 'Small runs' }),
          ),
        )
        .toHaveAttribute('href', '#small-runs')
        .expect(Locator.className('last-updated'))
        .toHaveText('Last updated: 30 November 2026')
        .expect(HtmlLocator.role('link', { name: 'Writing guide' }))
        .toHaveAttribute('href', '/wiki/guide');
    }),
  );

  it.effect('previous and next follow the sidebar', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(directivePage('Text.'));

      scene
        .expect(HtmlLocator.role('link', { name: 'NextTraining' }))
        .toHaveAttribute('href', '/training')
        .expect(HtmlLocator.role('link', { name: /^Previous/u }))
        .toBeAbsent();
    }),
  );

  it.effect('the home page opens with a hero of the title', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(home);

      scene
        .expect(Locator.className('hero'))
        .toHaveText('Fixture projectA small wiki.')
        .expect(Locator.inside(Locator.className('hero'), Locator.tag('h1')))
        .toExist();
    }),
  );

  it.effect('links go to page addresses, and repo files are named', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(home);

      scene
        .expect(HtmlLocator.role('link', { name: 'setup' }))
        .toHaveAttribute('href', '/setup#install')
        .expect(Locator.className('repo-file'))
        .toHaveAttribute('title', '../package.json');
    }),
  );

  it.effect('a missing page says it was not found', () =>
    Effect.gen(function* () {
      const { AppNoDeps } = makeApp(siteOf([home]), {});

      const scene = yield* HtmlScene.make(AppNoDeps, {
        route: SiteRoute.Page({ params: { '*': 'nope' } }),
      });

      scene
        .resolve(LoadPreferences, NO_PREFERENCES)
        .loadFailed('page', PageNotFound.make({ address: '/nope/' }))
        .expect(HtmlLocator.role('heading', { name: 'Not found' }))
        .toExist();
    }),
  );

  it.effect('the menu button opens the sidebar on a phone', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(training);

      scene
        .expect(HtmlLocator.role('button', { name: 'Menu' }))
        .toHaveAttribute('aria-expanded', 'false')
        .click(HtmlLocator.role('button', { name: 'Menu' }))
        .expect(HtmlLocator.role('button', { name: 'Close menu' }))
        .toHaveAttribute('aria-expanded', 'true');
    }),
  );
});

describe('the theme', () => {
  it.effect('the stored theme is shown and a choice is saved', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(home, {
        preferences: AppMessage.LoadedPreferences({ theme: 'dark', tabs: {} }),
      });

      scene
        .expect(HtmlLocator.role('combobox', { name: 'Theme' }))
        .toHaveValue('dark')
        .fire(HtmlLocator.role('combobox', { name: 'Theme' }), 'change', {
          value: 'light',
        })
        .expectExact(SavePreferences.make({ theme: 'light', tabs: {} }))
        .resolve(SavePreferences, Component.noop)
        .expect(HtmlLocator.role('combobox', { name: 'Theme' }))
        .toHaveValue('light');
    }),
  );
});

describe('code blocks', () => {
  const page = directivePage(
    '```ts\nconst a = 1;\n```\n\n```nope\nplain text\n```',
  );

  it.effect('a highlighted block renders its tokens in both themes', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(page, {
        highlighted: {
          [codeKey('ts', 'const a = 1;')]: [
            [
              {
                content: 'const',
                style: {
                  '--shiki-light': '#994CC3',
                  '--shiki-dark': '#C792EA',
                },
              },
              {
                content: ' a = 1;',
                style: {
                  '--shiki-light': '#403F53',
                  '--shiki-dark': '#D6DEEB',
                },
              },
            ],
          ],
        },
      });

      scene
        .expect(Locator.text('const'))
        .toHaveStyle({ '--shiki-light': '#994CC3', '--shiki-dark': '#C792EA' })
        .expect(Locator.attr('data-language', 'ts'))
        .toHaveText('const a = 1;');
    }),
  );

  it.effect('a block in an unknown language is plain text', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(page);

      scene
        .expect(Locator.attr('data-language', 'nope'))
        .toHaveText('plain text');
    }),
  );

  it.effect('a title frames the block as an editor tab', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage('```ts title="src/cache.ts"\nexport {};\n```'),
      );

      scene
        .expect(Locator.attr('data-frame', 'editor'))
        .toHaveText(/^src\/cache\.ts/u);
    }),
  );

  it.effect('a shell block is framed as a terminal', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(directivePage('```sh\nbun install\n```'));

      scene
        .expect(Locator.attr('data-frame', 'terminal'))
        .toHaveText(/^Terminal/u);
    }),
  );

  it.effect('marked, inserted and deleted lines carry their mark', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage('```ts {1} ins={2} del={3}\na;\nb;\nc;\n```'),
      );

      scene
        .expect(Locator.attr('data-mark', 'mark'))
        .toHaveText('a;')
        .expect(Locator.attr('data-mark', 'ins'))
        .toHaveText('b;')
        .expect(Locator.attr('data-mark', 'del'))
        .toHaveText('c;');
    }),
  );

  it.effect('a diff with a language marks its lines and drops the column', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage('```diff lang="ts"\n+const a = 2;\n-const a = 1;\n```'),
      );

      scene
        .expect(Locator.attr('data-mark', 'ins'))
        .toHaveText('const a = 2;')
        .expect(Locator.attr('data-mark', 'del'))
        .toHaveText('const a = 1;');
    }),
  );

  it.effect('marked text is wrapped in a mark', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage('```ts "cache"\nconst cache = 1;\n```'),
      );

      scene.expect(inPage(Locator.tag('mark'))).toHaveText('cache');
    }),
  );

  it.effect('the copy button copies the code and says so', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(directivePage('```sh\nbun install\n```'));

      scene
        .click(HtmlLocator.role('button', { name: 'Copy code' }))
        .expectExact(CopyCode.make({ key: 'code-0', code: 'bun install' }))
        .resolve(CopyCode, AppMessage.CopiedCode({ key: 'code-0' }))
        .expectExact(ClearCopy.make({ key: 'code-0' }))
        .expect(HtmlLocator.role('button', { name: 'Copied' }))
        .toExist()
        .resolve(ClearCopy, AppMessage.ClearedCopy({ key: 'code-0' }))
        .expect(HtmlLocator.role('button', { name: 'Copy code' }))
        .toExist();
    }),
  );

  it.effect('a Mermaid block shows its diagram', () =>
    Effect.gen(function* () {
      const source = 'graph TD\n  A --> B';

      const scene = yield* sceneOf(
        directivePage(`\`\`\`mermaid\n${source}\n\`\`\``),
        {
          diagrams: {
            [codeKey('mermaid', source)]: {
              tag: 'svg',
              attributes: { viewBox: '0 0 10 10' },
              children: [
                {
                  tag: 'text',
                  attributes: { x: '1', y: '1' },
                  children: ['A'],
                },
              ],
            },
          },
        },
      );

      scene
        .expect(
          Locator.inside(Locator.attr('data-diagram', ''), Locator.tag('svg')),
        )
        .toHaveAttribute('viewBox', '0 0 10 10')
        .expect(Locator.attr('data-language', 'mermaid'))
        .toBeAbsent();
    }),
  );
});

describe('directives', () => {
  it.effect('Aside renders its type and title', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(
          ':::Aside{type="caution" title="Before you deploy"}\nRun the migration.\n:::',
        ),
      );

      scene
        .expect(Locator.className('aside-caution'))
        .toHaveText('Before you deployRun the migration.');
    }),
  );

  it.effect('Aside without a title names its type', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(directivePage(':::Aside\nA note.\n:::'));

      scene.expect(Locator.className('aside-note')).toHaveText('NoteA note.');
    }),
  );

  it.effect('Steps numbers its list', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(':::Steps\n1. Clone.\n2. Install.\n:::'),
      );

      scene
        .expect(
          Locator.inside(
            Locator.className('steps'),
            HtmlLocator.role('listitem'),
          ),
        )
        .toHaveCount(2);
    }),
  );

  it.effect('Tabs shows the first tab and switches on a click', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(
          '::::Tabs\n:::Tab{label="Bun"}\nbun one\n:::\n:::Tab{label="Nix"}\nnix two\n:::\n::::',
        ),
      );

      scene
        .expect(HtmlLocator.role('tab', { name: 'Bun' }))
        .toHaveAttribute('aria-selected', 'true')
        .expect(Locator.attr('aria-label', 'Nix'))
        .toHaveAttribute('hidden', '')
        .click(HtmlLocator.role('tab', { name: 'Nix' }))
        .expectNone()
        .expect(HtmlLocator.role('tab', { name: 'Nix' }))
        .toHaveAttribute('aria-selected', 'true')
        .expect(Locator.attr('aria-label', 'Nix'))
        .toHaveAttribute('hidden', false)
        .expect(Locator.attr('aria-label', 'Bun'))
        .toHaveAttribute('hidden', '');
    }),
  );

  it.effect('synced Tabs switch together and keep the choice', () =>
    Effect.gen(function* () {
      const group =
        '::::Tabs{syncKey="pm"}\n:::Tab{label="Bun"}\nbun\n:::\n:::Tab{label="Nix"}\nnix\n:::\n::::';

      const scene = yield* sceneOf(
        directivePage(`:::::Aside\n${group}\n:::::\n\n${group}`),
      );

      scene
        .click(
          Locator.inside(
            Locator.className('aside-note'),
            HtmlLocator.role('tab', { name: 'Nix' }),
          ),
        )
        .expectExact(
          SavePreferences.make({ theme: 'auto', tabs: { 'sync:pm': 'Nix' } }),
        )
        .resolve(SavePreferences, Component.noop)
        .expect(
          Locator.and(
            HtmlLocator.role('tab', { name: 'Nix' }),
            Locator.attr('aria-selected', 'true'),
          ),
        )
        .toHaveCount(2);
    }),
  );

  it.effect('a stored tab choice opens synced Tabs on it', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(
          '::::Tabs{syncKey="pm"}\n:::Tab{label="Bun"}\nbun\n:::\n:::Tab{label="Nix"}\nnix\n:::\n::::',
        ),
        {
          preferences: AppMessage.LoadedPreferences({
            theme: 'auto',
            tabs: { 'sync:pm': 'Nix' },
          }),
        },
      );

      scene
        .expect(HtmlLocator.role('tab', { name: 'Nix' }))
        .toHaveAttribute('aria-selected', 'true');
    }),
  );

  it.effect('Details folds its content under a summary', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(':::Details{summary="Why bun"}\nOne runtime.\n:::'),
      );

      scene.expect(inPage(Locator.tag('summary'))).toHaveText('Why bun');
    }),
  );

  it.effect('Cards, Card and LinkCard', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(
          '::::Cards{stagger="true"}\n:::Card{title="Fast" icon="rocket"}\nFrom memory.\n:::\n::LinkCard{title="Setup" href="/setup/" description="Install it"}\n::::',
        ),
      );

      scene
        .expect(
          Locator.inside(Locator.className('cards'), Locator.className('card')),
        )
        .toHaveCount(2)
        .expect(Locator.inside(Locator.className('card'), Locator.tag('svg')))
        .toExist()
        .expect(HtmlLocator.role('link', { name: 'SetupInstall it' }))
        .toHaveAttribute('href', '/setup');
    }),
  );

  it.effect(
    'FileTree shows folders, files, highlights, comments and placeholders',
    () =>
      Effect.gen(function* () {
        const scene = yield* sceneOf(
          directivePage(
            ':::FileTree\n- src/\n  - **cache.ts** the cache\n  - …\n- package.json\n:::',
          ),
        );

        const tree = Locator.attr('data-file-tree', '');

        scene
          .expect(Locator.inside(tree, Locator.attr('data-entry', 'folder')))
          .toHaveText(/^src/u)
          .expect(Locator.inside(tree, Locator.attr('data-entry', 'file')))
          .toHaveCount(2)
          .expect(Locator.inside(tree, Locator.tag('p')))
          .toHaveText('the cache')
          .expect(
            Locator.inside(tree, Locator.attr('data-entry', 'placeholder')),
          )
          .toHaveText('…');
      }),
  );

  it.effect('Status renders a badge of its state and date', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage('Shards :Status[building]{date="2026-11-30"} now.'),
      );

      scene
        .expect(Locator.className('status-building'))
        .toHaveText('building 2026-11-30');
    }),
  );

  it.effect('Badge, Icon and LinkButton render inline', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(
          'New :Badge[beta]{variant="caution"} :Icon{name="star" label="Starred"}\n\n:LinkButton[Get started]{href="/setup/" icon="right-arrow"}',
        ),
      );

      scene
        .expect(Locator.attr('data-badge', 'caution'))
        .toHaveText('beta')
        .expect(HtmlLocator.role('img', { name: 'Starred' }))
        .toExist()
        .expect(HtmlLocator.role('link', { name: 'Get started' }))
        .toHaveAttribute('href', '/setup');
    }),
  );

  it.effect('Thread links into the board when its URL is known', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage('See :Thread[the cache talk]{id="cache-shards"}.'),
        { boardUrl: 'https://board.example.com' },
      );

      scene
        .expect(HtmlLocator.role('link', { name: 'the cache talk' }))
        .toHaveAttribute(
          'href',
          'https://board.example.com/?thread=cache-shards',
        );
    }),
  );

  it.effect('Thread renders its label and id without a board URL', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage('See :Thread[the cache talk]{id="cache-shards"}.'),
      );

      scene
        .expect(Locator.className('thread'))
        .toHaveText('the cache talk (cache-shards)')
        .expect(HtmlLocator.role('link', { name: 'the cache talk' }))
        .toBeAbsent();
    }),
  );

  it.effect('a host island renders through its view', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(directivePage('::Chart{run="main-1v1"}'), {
        config: hostConfig,
      });

      scene
        .expect(Locator.attr('data-run', 'main-1v1'))
        .toHaveText('Run main-1v1');
    }),
  );
});
