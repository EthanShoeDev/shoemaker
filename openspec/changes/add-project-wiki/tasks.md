# Tasks

## 1. Package scaffold

- [x] 1.1 Create `packages/wiki` as `shoemaker-wiki` (package.json with the `wiki` bin and `.`, `/alchemy` exports, tsconfig, tsdown and vitest configs, README stub), shaped like `packages/board`; verify `bunx turbo run lint:check --filter=shoemaker-wiki` passes on the empty package
- [x] 1.2 Pin Shiki in `packages/cli/src/versions.ts` and the root catalog, and add it to what `update:generated-versions` moves; verify the versions test covers the new entry

## 2. Page format and vocabulary

- [x] 2.1 Load pages from a wiki folder: address from path, group from first folder, home page from `index.md`, order and label from frontmatter; verify with unit tests over a fixture wiki (nested page, home page, ordering)
- [x] 2.2 Define the frontmatter Schema (`title`, `description`, optional `order`, `label`, `sources`, `verified`) and wire it into `MarkdownVite`/`MarkdownParser`; verify tests for an unknown field and a missing `description`, each naming the file
- [x] 2.3 Define the standard directive vocabulary (`Aside`, `Steps`, `Tabs`/`Tab`, `Details`, `Cards`/`Card`/`LinkCard`, `FileTree`, `Status`, `Thread`) with attribute Schemas; verify tests that raw HTML, an unknown directive and a bad attribute value fail with file and line
- [x] 2.4 Merge a host's directives and extra banned phrases from `wiki/wiki.config.ts`; verify a fixture host `Chart` island passes with `run` and fails without it

## 3. `wiki check` and the bin

- [x] 3.1 Check internal links and anchors (GitHub-style heading slugs), and links to files outside `wiki/` against files git tracks; verify tests for a broken anchor and a link to a deleted file
- [x] 3.2 Validate `Status` markers (fixed state set, real calendar dates); verify tests for a valid marker, an unknown state and `2026-02-30`
- [x] 3.3 Implement the prose check with default patterns, repo patterns and the inline-code/code-block exemption; verify tests for a match and for a name inside inline code
- [x] 3.4 Implement source staleness against git (`verified..HEAD` over each page's `sources`), including missing `verified`, sources matching no file, and an unknown commit with a fetch-history fix; verify each case in tests over a temporary git repo
- [x] 3.5 Generate `wiki/llms.txt` (home page first, then pages grouped and ordered as the sidebar) and check it for drift; verify a determinism test (two runs byte-identical) and a drift test naming the regenerate command
- [x] 3.6 Build the `wiki` bin with `effect/cli`: `check`, `catalog`, `verify <page>` (rewrites only `verified`), `status` (markers grouped by state, never failing on age); verify CLI tests for exit codes and that `verify` leaves the rest of the page byte-identical

## 4. The site

- [x] 4.1 Build the Effect UI app shell in the package: layout, sidebar of groups, per-page table of contents, Markdown node views and views for every standard directive; verify Story tests of `update` and Scene tests of the layout and each directive view
- [x] 4.2 Highlight code blocks with Shiki at build time through the `CodeBlock` override; verify a test that a `ts` fence renders highlighted markup and an unknown language falls back to plain text
- [x] 4.3 Prerender every page and a 404, serve `/llms.txt` from `wiki/llms.txt`, and serve the built-in writing guide at `/wiki/guide/`; verify a build test over the fixture wiki that each page's HTML contains its text with no script run
- [x] 4.4 Emit a build-time search index (titles, headings, text) loaded on first search, and search it in the browser; verify a Story test that a heading-only word ranks that page and heading first
- [x] 4.5 Implement `wiki dev` and `wiki build` over the host's `wiki/` with host islands; verify the fixture wiki builds and its host island renders, and that saving a page in dev updates the page
- [x] 4.6 Render `Thread` references as links when a board app URL is known (from the stack, or `BOARD_APP_URL` locally) and as label plus id otherwise, and check ids against the board's id limit without network; verify tests for both renderings, an over-long id, and a check run with no network

## 5. Board thread addresses

- [x] 5.1 Give each thread in the board web app an address that names its id, open it after sign-in, and say when the thread does not exist; verify Story and Scene tests for a signed-in open, an open through sign-in and an unknown id, and update `packages/board/README.md`

## 6. Hosting

- [x] 6.1 Add `Wiki` to `shoemaker-wiki/alchemy`: a Cloudflare Worker serving the prerendered assets, outputting its URL, taking an optional board app URL; verify it typechecks in a fixture stack and a unit test of its props (no `infra:plan` or deploy)
- [x] 6.2 Add private visibility: a Cloudflare Access application and allow policy whose emails come from a secret, failing before any resource when the secret is unset; verify a unit test of the missing-secret failure with stubbed layers and a typecheck of the private stack
- [x] 6.3 Bind `domain` on `prod` and `<stage>.<domain>` elsewhere, as `effect-ui` apps do; verify a unit test of the per-stage domain
- [x] 6.4 Write the package README: format, vocabulary, checks, hosting options, the one-time Zero Trust setup, and that visibility hides the site but not a public repo's `wiki/`; verify every command it shows runs against the fixture wiki

## 7. Shoemaker CLI

- [x] 7.1 Add the `wiki` key to the config Schema (`local`, or `cloudflare` with optional `visibility` and `domain`), its validation (Cloudflare deploy required; `visibility` and `domain` rejected on `local`) and `render.ts` output; verify config tests for each accepted and rejected shape
- [x] 7.2 Add the wiki generator: `shoemaker-wiki` root dev dependency, `wiki:dev`, `wiki:build`, `wiki:check` and `wiki:catalog` scripts, `wiki:check` in `lint:check` and `wiki:catalog` in `lint`, and seed pages (`index.md`, `status.md`, `map.md`, `lessons.md`, `llms.txt`) as starter files; verify sync tests that seeds are written once and edits survive a second sync
- [x] 7.3 Emit the `Wiki` resource in the infra stack for `hosting: 'cloudflare'` (none for `local`), the allow-list secret definition when private, and the board app URL when the stack deploys the board; verify generator tests for local, public, private and with-board stacks
- [x] 7.4 Fetch full git history in generated CI when the repo has a wiki; verify a generator test of the workflow
- [x] 7.5 Write `packages/wiki/skills/wiki/SKILL.md` (read the catalog first, update pages before done, list narrow sources, read the diff before `verify`, link evidence instead of copying it, record decisions in the page and link their thread, never approve one's own plan, add a lessons entry ending in a rule) and a catalog entry `wiki` when the repo depends on `shoemaker-wiki`; verify skill sync tests with and without the dependency
- [x] 7.6 Add the AGENTS.md wiki region; verify generator tests with and without `wiki`
- [x] 7.7 Add the wiki to the `init` wizard (off, local, or Cloudflare with visibility); verify the wizard test covers each choice
- [x] 7.8 Add an e2e preset with a hosted private wiki beside the board, and give an existing preset `hosting: 'local'`; verify `bun run test` generates, installs, runs `wiki:check` and `wiki:build`, and reports no `sync --check` drift
- [x] 7.9 Document the `wiki` key and `shoemaker-wiki` in README.md (package table, config reference); verify the documented config passes validation in a test

## 8. This repo's own wiki

- [x] 8.1 Add `shoemaker-wiki` as a root dev dependency with the `wiki:*` scripts, `wiki:check` in `lint:check`, and `wiki/` seeded by hand (this repo has no `shoemaker.config.ts`); verify `bun run wiki:check` passes
- [x] 8.2 Write `wiki/map.md`, `wiki/status.md` and `wiki/lessons.md` for this repo, with narrow `sources` on the map, linking to `openspec/specs` instead of restating requirements; verify `wiki:check` and `wiki:build` pass
- [x] 8.3 Rewrite AGENTS.md's "README.md is the only prose doc outside `openspec/`" rule to name `wiki/`, what belongs there and what stays in specs; verify the wiki skill and region are present and `wiki:check` passes
- [x] 8.4 Add a patch changeset whose body gives numbered steps for moving a hand-built docs site onto `shoemaker-wiki` (content to `wiki/`, link rewrite, emoji badges to `:Status`, islands to `wiki/wiki.config.ts`, delete the old site); verify `bunx changeset status` lists it

## 9. Integration

- [x] 9.1 Run `bunx turbo run lint:check` and `bunx turbo run test` across the repo; verify both pass with zero warnings

## 10. Site redesign and richer directives

- [x] 10.1 Pin beautiful-mermaid in `packages/cli/src/versions.ts` (in `CATALOG_FOLLOWS`) and the root catalog, as a dependency of `shoemaker-wiki`; verify the versions test covers it
- [x] 10.2 Replace the stylesheet with Tailwind CSS (utilities in the views, the typography plugin for prose, the Tailwind entry as the only CSS; Tailwind, `@tailwindcss/vite` and the plugin pinned in `versions.ts` and the root catalog) in a Starlight-like look with light and dark, a light/dark/auto select stored in `localStorage` and applied before paint, Shiki's themes following it, and `theme: { accent }` in `wiki.config.ts` checked as a hex color; verify Scene tests of the select, a build test that the host's accent reaches the CSS, and a check test for a bad accent
- [x] 10.3 Build the chrome: header with title, search button and theme select; collapsible sidebar groups; a table of contents that highlights the heading being read; previous and next links in sidebar order; the page's last commit date from git; a menu button and collapsed table of contents on a phone; a hero on the home page; verify Scene tests of each and a build test for previous/next and the last-updated date
- [x] 10.4 Turn search into a dialog opened from the header or Ctrl+K (⌘K), with arrow keys and Enter moving through and opening results; verify Story and Scene tests for opening, moving and opening a result
- [x] 10.5 Add `Badge`, `Icon` (a built-in set of inline SVG icons), `LinkButton`, `icon` on `Aside`, `Card` and `Tab`, `stagger` on `Cards`, and `syncKey` on `Tabs` (persisted across pages); verify a check test for an unknown icon and Scene tests of each view and of synced tabs
- [x] 10.6 Rebuild `FileTree`: folders and files from the nested list, trailing `/`, bold highlight, comments, `...` placeholders, icons by file type, collapsible folders, and a check that it holds one list; verify Scene tests of each entry kind and a check test for a `FileTree` holding a paragraph
- [x] 10.7 Parse code-fence options (`title`, line ranges, `ins`/`del`, text markers, `lang` on `diff`) for both highlighting and rendering, with editor and terminal frames and a copy button, and fail `wiki check` on any other option; verify tests for a titled block with a marked line, a highlighted `diff`, a terminal frame and an unknown option
- [x] 10.8 Render ` ```mermaid ` fences at build time with beautiful-mermaid into elements (no raw HTML, its font import dropped, ids prefixed per diagram) colored by the theme's variables, and fail `wiki check` on a fence that doesn't render; verify a build test that a flowchart's SVG is in the HTML with no script run and a check test for `pie`
- [x] 10.9 Rewrite the writing guide to show every directive rendered beside its source, use the directives in the seed pages and this repo's `wiki/`, and review screenshots of the guide, status and home pages in light, dark and phone widths; verify `wiki:check` and `wiki:build` pass here and the seeds still pass `wiki check`
- [x] 10.10 Update the package README (vocabulary, fence options, diagrams, theme) and the changeset, then run `bunx turbo run lint:check` and `bunx turbo run test` across the repo; verify both pass with zero warnings
