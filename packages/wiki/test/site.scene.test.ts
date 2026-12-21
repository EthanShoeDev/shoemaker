import { describe, it } from '@effect/vitest';
import { Array, Effect, String } from 'effect';
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing';
import { Locator } from 'effect/ui/testing';

import { makeApp, PageNotFound } from '../site/src/app.ts';
import type { Highlighted } from '../site/src/data.ts';
import { codeKey } from '../site/src/data.ts';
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

/** A scene of the site at `page`, with the page loaded. */
const sceneOf = (
  page: Page,
  options: {
    readonly config?: WikiConfig;
    readonly boardUrl?: string;
    readonly highlighted?: Highlighted;
  } = {},
) => {
  const { AppNoDeps } = makeApp(
    siteOf(
      Array.dedupeWith(
        [home, training, page],
        (a, b) => a.address === b.address,
      ),
      { boardUrl: options.boardUrl },
    ),
    options.config ?? {},
  );

  const route =
    page.address === '/'
      ? SiteRoute.Home()
      : SiteRoute.Page({ params: { '*': String.slice(1, -1)(page.address) } });

  return Effect.map(HtmlScene.make(AppNoDeps, { route }), (scene) =>
    scene.loaded('page', loadedOf(page, options.highlighted)),
  );
};

const directivePage = (body: string) =>
  pageOf(
    'guide-test.md',
    sourceOf('Directives', `# Directives\n\n${body}`),
    hostConfig,
  );

describe('the layout', () => {
  it.effect('shows the groups, the page, its contents and the footer', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(training);

      scene
        .expect(HtmlLocator.role('navigation', { name: 'Pages' }))
        .toHaveText(/Training/u)
        .expect(HtmlLocator.role('link', { name: 'Training' }))
        .toHaveAttribute('aria-current', 'page')
        .expect(HtmlLocator.role('heading', { name: 'Training', level: 1 }))
        .toExist()
        .expect(HtmlLocator.role('navigation', { name: 'On this page' }))
        .toHaveText('On this pageRunsSmall runs')
        .expect(HtmlLocator.role('link', { name: 'Small runs' }))
        .toHaveAttribute('href', '#small-runs')
        .expect(HtmlLocator.role('link', { name: 'Writing guide' }))
        .toHaveAttribute('href', '/wiki/guide');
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
        .loadFailed('page', PageNotFound.make({ address: '/nope/' }))
        .expect(HtmlLocator.role('heading', { name: 'Not found' }))
        .toExist();
    }),
  );
});

describe('code blocks', () => {
  const page = directivePage(
    '```ts\nconst a = 1;\n```\n\n```nope\nplain text\n```',
  );

  it.effect('a highlighted block renders its tokens', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(page, {
        highlighted: {
          [codeKey('ts', 'const a = 1;')]: [
            [
              { content: 'const', style: { color: '#D73A49' } },
              { content: ' a = 1;', style: { color: '#24292E' } },
            ],
          ],
        },
      });

      scene
        .expect(Locator.text('const'))
        .toHaveStyle({ color: '#D73A49' })
        .expect(Locator.attr('data-language', 'ts'))
        .toHaveText('const a = 1;');
    }),
  );

  it.effect('a block in an unknown language is plain text', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(page);

      scene
        .expect(Locator.attr('data-language', 'nope'))
        .toHaveText('plain text')
        .expect(
          Locator.inside(
            Locator.attr('data-language', 'nope'),
            Locator.className('line'),
          ),
        )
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

  it.effect('Tabs shows a label per tab and switches without a script', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(
          '::::Tabs\n:::Tab{label="Bun"}\nbun one\n:::\n:::Tab{label="Nix"}\nnix two\n:::\n::::',
        ),
      );

      scene
        .expect(HtmlLocator.role('radio', { name: 'Bun' }))
        .toBeChecked()
        .expect(HtmlLocator.role('radio', { name: 'Nix' }))
        .toBeChecked(false)
        .expect(Locator.attr('aria-label', 'Nix'))
        .toHaveText('nix two');
    }),
  );

  it.effect('Details folds its content under a summary', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(':::Details{summary="Why bun"}\nOne runtime.\n:::'),
      );

      scene.expect(Locator.tag('summary')).toHaveText('Why bun');
    }),
  );

  it.effect('Cards, Card and LinkCard', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(
          '::::Cards\n:::Card{title="Fast"}\nFrom memory.\n:::\n::LinkCard{title="Setup" href="/setup/" description="Install it"}\n::::',
        ),
      );

      scene
        .expect(
          Locator.inside(Locator.className('cards'), Locator.className('card')),
        )
        .toHaveCount(2)
        .expect(HtmlLocator.role('link', { name: 'SetupInstall it' }))
        .toHaveAttribute('href', '/setup');
    }),
  );

  it.effect('FileTree renders its list', () =>
    Effect.gen(function* () {
      const scene = yield* sceneOf(
        directivePage(':::FileTree\n- src/\n  - cache.ts\n:::'),
      );

      scene.expect(Locator.className('file-tree')).toHaveText(/cache\.ts/u);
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
