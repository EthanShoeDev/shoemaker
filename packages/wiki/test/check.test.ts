import { describe, expect, it, vi } from '@effect/vitest';
import { Array, Effect, FileSystem, Path, String } from 'effect';
import type { ChildProcessSpawner } from 'effect/process';

import { catalogOf } from '../src/catalog.ts';
import {
  checkWiki,
  formatProblem,
  loadWiki,
  writeCatalog,
} from '../src/wiki.ts';
import { commitAll, fixtureRepo, git, services } from './support.ts';

const check = (root: string) =>
  Effect.map(
    Effect.provide(checkWiki(root), services(root)),
    Array.map(formatProblem),
  );

const expectProblems = (root: string, expected: ReadonlyArray<string>) =>
  Effect.map(check(root), (problems) => expect(problems).toEqual(expected));

const write = Effect.fnUntraced(function* (
  root: string,
  file: string,
  text: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = path.join(root, file);

  yield* fs.makeDirectory(path.dirname(target), { recursive: true });
  yield* fs.writeFileString(target, text);
});

const page = (title: string, body: string, extra = '') =>
  `---\ntitle: ${title}\ndescription: ${title} page.\n${extra}---\n\n# ${title}\n\n${body}\n`;

/** Adds a page and regenerates the catalog, so only the page is checked. */
const addPage = Effect.fnUntraced(function* (
  root: string,
  file: string,
  text: string,
) {
  yield* write(root, file, text);
  yield* Effect.provide(writeCatalog(root), services(root));
});

const inRepo = <A, E>(
  test: (
    root: string,
  ) => Effect.Effect<
    A,
    E,
    FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
  >,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const root = yield* fixtureRepo;

      return yield* test(root);
    }),
  ).pipe(Effect.provide(services('.')));

describe('wiki check', () => {
  it.effect('passes the fixture wiki', () =>
    inRepo((root) => expectProblems(root, [])),
  );

  describe('thread references', () => {
    it.effect('pass for a thread the board never saw, with no network', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/decisions.md',
            page('Decisions', 'Made in :Thread[a talk]{id="never-started"}.'),
          );

          vi.stubGlobal('fetch', () => Promise.reject(new Error('no network')));

          yield* Effect.ensuring(
            expectProblems(root, []),
            Effect.sync(() => vi.unstubAllGlobals()),
          );
        }),
      ),
    );
  });

  describe('links', () => {
    it.effect('fails on an anchor its page lacks, with the line', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page('Notes', 'Read [scaling](/training/scaling/#nope).'),
          );

          yield* expectProblems(root, [
            'wiki/notes.md:8: Link "/training/scaling/#nope" points to #nope, which is no heading of /training/scaling/.',
          ]);
        }),
      ),
    );

    it.effect('fails on a page that does not exist', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              'See [gone](./gone.md) and [ok](./setup.md#install).',
            ),
          );

          yield* expectProblems(root, [
            'wiki/notes.md:8: Link "./gone.md" points to /gone/, which is no page.',
          ]);
        }),
      ),
    );

    it.effect('fails on a link to a file git no longer tracks', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          yield* write(root, 'src/old.ts', 'export {};\n');

          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              'Read [the old module](../src/old.ts) or [src](../src/).',
            ),
          );

          yield* commitAll(root, 'notes');
          yield* expectProblems(root, []);

          yield* fs.remove(`${root}/src/old.ts`);
          yield* write(root, 'src/new.ts', 'export {};\n');
          yield* commitAll(root, 'delete old');

          yield* expectProblems(root, [
            'wiki/notes.md:8: Link "../src/old.ts" points to src/old.ts, which git does not track.',
          ]);
        }),
      ),
    );
  });

  describe('status markers', () => {
    it.effect('fail on an unknown state, with the line', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              'Fine :Status[done]{date="2026-12-21"}.\n\nNot :Status[shipped]{date="2026-12-21"}.',
            ),
          );

          yield* expectProblems(root, [
            'wiki/notes.md:10: Unknown status "shipped". A status is one of: idea, proposed, approved, building, done, partial, blocked, dropped.',
          ]);
        }),
      ),
    );

    it.effect.each([
      ['a list', '1. Do this:\n\n     ```md\n     :Status[bogus]\n     ```'],
      ['a nested list', '- a\n  - b\n\n    ~~~md\n    :Status[bogus]\n    ~~~'],
      ['a list item, first', '- ```md\n  :Status[bogus]\n  ```'],
      ['a quote', '> ```md\n> :Status[bogus]\n> ```'],
    ] as const)('are not read from a code block in %s', ([, body]) =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(root, 'wiki/notes.md', page('Notes', body));
          yield* expectProblems(root, []);
        }),
      ),
    );

    it.effect.each([
      [
        'its list ends',
        '- a\n\n  ```md\n  code\n\nNot :Status[bogus]{date="2026-12-21"}.',
        13,
      ],
      [
        'its quote ends',
        '> ```md\n> code\n\nNot :Status[bogus]{date="2026-12-21"}.',
        11,
      ],
      [
        'it is indented code',
        '    ```md\n\nNot :Status[bogus]{date="2026-12-21"}.',
        10,
      ],
      [
        'it is inline code',
        '```md``` is code.\n\nNot :Status[bogus]{date="2026-12-21"}.',
        10,
      ],
    ] as const)('are read after a fence when %s', ([, body, line]) =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(root, 'wiki/notes.md', page('Notes', body));
          const problems = yield* check(root);

          expect(problems).toHaveLength(1);
          expect(problems[0]).toContain(
            `wiki/notes.md:${line}: Unknown status "bogus"`,
          );
        }),
      ),
    );

    it.effect('fail on a date that is not on the calendar', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page('Notes', 'Done :Status[done]{date="2026-02-30"}.'),
          );

          const [problem, ...rest] = yield* check(root);

          expect(rest).toEqual([]);
          expect(problem).toMatch(
            /^wiki\/notes\.md:8: Invalid attributes for inline island "Status"/u,
          );
          expect(problem).toContain('a real calendar date');
        }),
      ),
    );
  });

  describe('blocks', () => {
    it.effect('pass for fence options, a diagram and a file tree', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              '```ts title="src/a.ts" {1} ins={2} "cache"\nconst cache = 1;\nexport {};\n```\n\n```diff lang="ts"\n+a;\n```\n\n```mermaid\ngraph TD\n  A --> B\n```\n\n:::FileTree\n- src/\n  - **a.ts** the entry\n:::',
            ),
          );

          yield* expectProblems(root, []);
        }),
      ),
    );

    it.effect('fail on an unknown fence option, with the line', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page('Notes', 'Text.\n\n```ts wrap=true\nconst a = 1;\n```'),
          );

          const [problem, ...rest] = yield* check(root);

          expect(rest).toEqual([]);
          expect(problem).toMatch(
            /^wiki\/notes\.md:10: Unknown code block option `wrap=true`/u,
          );
        }),
      ),
    );

    it.effect('fail with the right line after indented code', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              '    ```md\n\n- a\n\n  ```ts wrap=true\n  const a = 1;\n  ```',
            ),
          );

          const [problem, ...rest] = yield* check(root);

          expect(rest).toEqual([]);
          expect(problem).toMatch(
            /^wiki\/notes\.md:12: Unknown code block option `wrap=true`/u,
          );
        }),
      ),
    );

    it.effect('fail on a diagram that does not render, naming the types', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page('Notes', '```mermaid\npie title Pets\n  "Dogs" : 3\n```'),
          );

          const [problem, ...rest] = yield* check(root);

          expect(rest).toEqual([]);
          expect(problem).toMatch(
            /^wiki\/notes\.md:8: The diagram doesn't render: /u,
          );
          expect(problem).toContain('`sequenceDiagram`');
        }),
      ),
    );

    it.effect('fail on two tabs with one label in a group, with the line', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const tab = ':::Tab{label="Bun"}\nText.\n:::';

          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              `::::Tabs\n${tab}\n::::\n\n::::Tabs\n${tab}\n${tab}\n::::`,
            ),
          );

          yield* expectProblems(root, [
            'wiki/notes.md:14: Two tabs in one `Tabs` have the label "Bun".',
          ]);
        }),
      ),
    );

    it.effect('fail on a file tree that is not one list, with the line', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page('Notes', ':::FileTree\nJust text.\n:::'),
          );

          yield* expectProblems(root, [
            'wiki/notes.md:8: A `FileTree` holds one bulleted list: a nested list is a folder’s contents.',
          ]);
        }),
      ),
    );
  });

  describe('icons', () => {
    it.effect('fail on an icon the set lacks, with the line', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page('Notes', 'A :Icon{name="unicorn"} here.'),
          );

          const [problem, ...rest] = yield* check(root);

          expect(rest).toEqual([]);
          expect(problem).toMatch(
            /^wiki\/notes\.md:8: Invalid attributes for inline island "Icon"/u,
          );
        }),
      ),
    );
  });

  describe('the theme', () => {
    it.effect('fails on an accent that is not a hex color', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const config = path.join(root, 'wiki/wiki.config.ts');

          const source = yield* fs.readFileString(config);

          yield* fs.writeFileString(
            config,
            String.replace(
              'export default defineWiki({',
              "export default defineWiki({\n  theme: { accent: 'purple' },",
            )(source),
          );

          yield* expectProblems(root, [
            'wiki/wiki.config.ts: The accent "purple" is not a hex color such as `#7c3aed`.',
          ]);
        }),
      ),
    );
  });

  describe('prose', () => {
    it.effect('fails on process talk, naming the phrase', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              'Claude rewrote this section.\n\nWe agreed on it per our chat.',
            ),
          );

          const problems = yield* check(root);

          expect(problems).toHaveLength(2);
          expect(problems[0]).toMatch(
            /^wiki\/notes\.md:8: "Claude" is about how the page was written/u,
          );
          expect(problems[1]).toMatch(/^wiki\/notes\.md:10: "per our chat"/u);
        }),
      ),
    );

    it.effect('exempts inline code and code blocks', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/notes.md',
            page(
              'Notes',
              'The `claude` binary reads it.\n\n```sh\nclaude --help # the user runs it\n```',
            ),
          );

          yield* expectProblems(root, []);
        }),
      ),
    );
  });

  describe('the catalog', () => {
    it.effect('is the same bytes every time', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const wiki = yield* loadWiki(root);

          expect(catalogOf(wiki.pages)).toBe(
            catalogOf(Array.reverse(wiki.pages)),
          );

          yield* Effect.provide(writeCatalog(root), services(root));
          const first = yield* fs.readFileString(`${root}/wiki/llms.txt`);
          yield* Effect.provide(writeCatalog(root), services(root));

          const second = yield* fs.readFileString(`${root}/wiki/llms.txt`);

          expect(second).toBe(first);
        }),
      ),
    );

    it.effect('fails when a page is added without regenerating it', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* write(root, 'wiki/notes.md', page('Notes', 'New.'));

          yield* expectProblems(root, [
            'wiki/llms.txt: The catalog is out of date with the pages. Regenerate it with `wiki catalog` (`bun run wiki:catalog`).',
          ]);
        }),
      ),
    );
  });

  describe('sources', () => {
    /** A page about `src/`, verified at the commit that adds it. */
    const withSourcedPage = (root: string) =>
      Effect.gen(function* () {
        yield* write(root, 'src/board.ts', 'export const a = 1;\n');
        yield* write(root, 'src/limits.ts', 'export const b = 1;\n');
        const base = yield* commitAll(root, 'src');

        yield* addPage(
          root,
          'wiki/board.md',
          page(
            'Board',
            'How the board works.',
            `sources: src/**\nverified: ${base}\n`,
          ),
        );

        yield* commitAll(root, 'board page');

        return base;
      });

    it.effect('pass while nothing they match changed', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* withSourcedPage(root);
          yield* write(root, 'README.md', 'Unrelated.\n');
          yield* commitAll(root, 'readme');

          yield* expectProblems(root, []);
        }),
      ),
    );

    it.effect(
      'fail when a later commit changes one, naming the page and file',
      () =>
        inRepo((root) =>
          Effect.gen(function* () {
            const base = yield* withSourcedPage(root);
            yield* write(root, 'src/board.ts', 'export const a = 2;\n');
            yield* commitAll(root, 'change board');

            const [problem, ...rest] = yield* check(root);

            expect(rest).toEqual([]);
            expect(problem).toBe(
              `wiki/board.md: Sources changed since ${base}: src/board.ts. Read the changes (\`git diff ${base} -- src/board.ts\`), update the page, then run \`wiki verify wiki/board.md\`.`,
            );
          }),
        ),
    );

    it.effect(
      'fail on an uncommitted change, until the page changes with it',
      () =>
        inRepo((root) =>
          Effect.gen(function* () {
            yield* withSourcedPage(root);
            yield* write(root, 'src/limits.ts', 'export const b = 2;\n');

            const stale = yield* check(root);

            expect(stale).toHaveLength(1);
            const fs = yield* FileSystem.FileSystem;
            const board = yield* fs.readFileString(`${root}/wiki/board.md`);

            yield* write(
              root,
              'wiki/board.md',
              String.replace(
                'How the board works.',
                'How the board and its limits work.',
              )(board),
            );

            // Committed together, the page edit reviews the source change.
            yield* expectProblems(root, []);
            yield* commitAll(root, 'limits and page');
            yield* expectProblems(root, []);
          }),
        ),
    );

    it.effect('fail when sources match no tracked file', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          const head = yield* git(root, 'rev-parse', 'HEAD');

          yield* addPage(
            root,
            'wiki/old.md',
            page(
              'Old',
              'Gone.',
              `sources: packages/old/**\nverified: ${head}\n`,
            ),
          );

          yield* expectProblems(root, [
            'wiki/old.md: Source "packages/old/**" matches no file git tracks. Name the files the page describes.',
          ]);
        }),
      ),
    );

    it.effect('fail without a verified commit', () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/a.md',
            page('A', 'A.', 'sources: wiki/setup.md\n'),
          );

          yield* expectProblems(root, [
            'wiki/a.md: The page lists sources but no `verified` commit. Read the sources, then run `wiki verify wiki/a.md`.',
          ]);
        }),
      ),
    );

    it.effect("fail on a verified commit the clone doesn't have", () =>
      inRepo((root) =>
        Effect.gen(function* () {
          yield* addPage(
            root,
            'wiki/a.md',
            page(
              'A',
              'A.',
              `sources: wiki/setup.md\nverified: ${String.repeat(40)('1')}\n`,
            ),
          );

          yield* expectProblems(root, [
            `wiki/a.md: The \`verified\` commit ${String.repeat(40)('1')} is not in this clone's history. Fetch more history (\`git fetch --unshallow\`, or \`fetch-depth: 0\` in CI).`,
          ]);
        }),
      ),
    );
  });
});
