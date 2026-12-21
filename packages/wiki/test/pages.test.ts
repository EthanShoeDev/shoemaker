import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import { Array, Effect, FileSystem, Option, String } from 'effect';
import { LIMITS } from 'shoemaker-board';

import { checkBlocks } from '../src/blocks.ts';
import { ICON_NAMES } from '../src/icons.ts';
import {
  addressOf,
  groupOf,
  headingsOf,
  navigationOf,
  parsePage,
  slugOf,
} from '../src/pages.ts';
import { THREAD_ID_MAX } from '../src/vocabulary.ts';
import { loadWiki } from '../src/wiki.ts';
import { FIXTURE, GUIDE } from './support.ts';

const page = (body: string, frontmatter = 'title: A\ndescription: B') =>
  `---\n${frontmatter}\n---\n\n${body}\n`;

const problemsOf = (source: string) =>
  Array.map(
    parsePage('a.md', source, {}).problems,
    ({ file, line, message }) => `${file}:${line}: ${message}`,
  );

describe('addresses', () => {
  it('come from the path', () => {
    expect(addressOf('index.md')).toBe('/');
    expect(addressOf('training/scaling.md')).toBe('/training/scaling/');
    expect(addressOf('training/index.md')).toBe('/training/');
    expect(addressOf('gpu/design.md')).toBe('/gpu/design/');
  });

  it('take their group from the first folder', () => {
    expect(groupOf('training/scaling.md')).toEqual(Option.some('training'));
    expect(groupOf('setup.md')).toEqual(Option.none());
  });

  it('anchor headings as GitHub does', () => {
    expect(slugOf("What's next? (v2)")).toBe('whats-next-v2');

    const { page: parsed } = parsePage(
      'a.md',
      page('# Notes\n\n## Notes\n\n## `wiki check` runs'),
      {},
    );

    expect(Array.map(headingsOf(parsed.document), ({ slug }) => slug)).toEqual([
      'notes',
      'notes-1',
      'wiki-check-runs',
    ]);
  });
});

describe('the fixture wiki', () => {
  it.effect('loads every page with no problems', () =>
    Effect.gen(function* () {
      const wiki = yield* loadWiki(FIXTURE);

      expect(wiki.problems).toEqual([]);

      expect(Array.map(wiki.pages, ({ address }) => address)).toEqual([
        '/',
        '/plans/caching/',
        '/setup/',
        '/training/',
        '/training/scaling/',
      ]);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.effect('orders the sidebar: top-level pages, then groups', () =>
    Effect.gen(function* () {
      const wiki = yield* loadWiki(FIXTURE);

      const nav = Array.map(navigationOf(wiki.pages), (group) => [
        group.label,
        Array.map(group.pages, ({ address }) => address),
      ]);

      // The home page leads the site, not the sidebar. `training` has an
      // index with `order: 2`; `plans` has none, so it comes after.
      expect(nav).toEqual([
        ['', ['/setup/']],
        ['Training', ['/training/', '/training/scaling/']],
        ['plans', ['/plans/caching/']],
      ]);
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});

describe('frontmatter', () => {
  it('rejects an unknown field, naming the file and the field', () => {
    const [problem] = problemsOf(
      page('# A', 'title: A\ndescription: B\nauthor: x'),
    );

    expect(problem).toMatch(
      /^wiki\/a\.md:4: Unknown frontmatter field "author"/u,
    );
  });

  it('requires a description, naming the file', () => {
    const [problem] = problemsOf(page('# A', 'title: A'));

    expect(problem).toMatch(/^wiki\/a\.md:\d+: Invalid frontmatter/u);
    expect(problem).toContain('description');
  });

  it('requires a frontmatter block', () => {
    expect(problemsOf('# A\n')).toEqual([
      'wiki/a.md:1: A page starts with frontmatter: a `---` block with `title` and `description`.',
    ]);
  });

  it('decodes order and holds verified to a commit id', () => {
    const { page: parsed } = parsePage(
      'a.md',
      page('# A', 'title: A\ndescription: B\norder: 3'),
      {},
    );

    expect(parsed.frontmatter.order).toBe(3);

    expect(
      problemsOf(page('# A', 'title: A\ndescription: B\nverified: main')),
    ).toHaveLength(1);
  });
});

describe('the vocabulary', () => {
  it('rejects raw HTML with the file and line', () => {
    const [problem] = problemsOf(page('# A\n\n<div>hi</div>'));

    expect(problem).toMatch(
      /^wiki\/a\.md:8: Unsupported markdown node "html"/u,
    );
  });

  it('rejects an unknown directive, naming it', () => {
    const [problem] = problemsOf(page(':::Asside{type="note"}\nhi\n:::'));

    expect(problem).toMatch(/^wiki\/a\.md:6: Unknown island "Asside"/u);
  });

  it('rejects an attribute value its schema refuses', () => {
    const [problem] = problemsOf(page(':::Aside{type="loud"}\nhi\n:::'));

    expect(problem).toMatch(
      /^wiki\/a\.md:6: Invalid attributes for island "Aside"/u,
    );
  });

  it('accepts every standard directive', () => {
    expect(
      problemsOf(
        page(
          Array.join(
            [
              ':::Aside{type="caution" title="Heads up"}',
              'Careful.',
              ':::',
              '',
              ':::Steps',
              '1. One',
              ':::',
              '',
              '::::Tabs',
              ':::Tab{label="a"}',
              'A',
              ':::',
              '::::',
              '',
              ':::Details{summary="More"}',
              'Hidden.',
              ':::',
              '',
              '::::Cards',
              ':::Card{title="A"}',
              'Body.',
              ':::',
              '::LinkCard{title="B" href="/b/"}',
              '::::',
              '',
              ':::FileTree',
              '- a/',
              ':::',
              '',
              'Shipped :Status[done]{date="2026-12-21"} in :Thread[the thread]{id="t-1"}.',
            ],
            '\n',
          ),
        ),
      ),
    ).toEqual([]);
  });

  it("holds thread ids to the board's limit", () => {
    expect(THREAD_ID_MAX).toBe(LIMITS.id);

    const [problem] = problemsOf(
      page(`See :Thread[it]{id="${String.repeat(LIMITS.id + 1)('x')}"}.`),
    );

    expect(problem).toMatch(
      /^wiki\/a\.md:6: Invalid attributes for inline island "Thread"/u,
    );
  });
});

describe('host directives', () => {
  it.effect('pass with their attribute and fail without it', () =>
    Effect.gen(function* () {
      const wiki = yield* loadWiki(FIXTURE);

      expect(
        parsePage('chart.md', page('::Chart{run="main-1v1"}'), wiki.config)
          .problems,
      ).toEqual([]);

      const [problem] = parsePage(
        'chart.md',
        page('::Chart'),
        wiki.config,
      ).problems;

      expect(problem?.line).toBe(6);
      expect(problem?.message).toMatch(
        /Invalid attributes for island "Chart"/u,
      );
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});

describe('the guide', () => {
  it.effect('parses, passes the block checks and shows every icon', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const source = yield* fs.readFileString(GUIDE);
      const { page: guide, problems } = parsePage('wiki/guide.md', source, {});

      expect(problems).toEqual([]);
      expect(checkBlocks([guide])).toEqual([]);

      for (const name of ICON_NAMES)
        expect(source, name).toContain(`:Icon{name="${name}"}`);
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});
