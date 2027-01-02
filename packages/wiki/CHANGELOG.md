# shoemaker-wiki

## 0.2.21

### Patch Changes

- [`6ba245f`](https://github.com/EthanShoeDev/shoemaker/commit/6ba245fd2b471f6421e182d783d7ea7dfbcad45e) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `shoemaker-wiki` needs `effect` 4.2.2, whose Markdown parser returns a page's
  frontmatter already decoded. With an earlier `shoemaker-wiki`, `wiki check` on
  `effect` 4.2.2 reports every page as missing its frontmatter: update both
  together.

- [`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Wiki site fixes:
  
  - A heading that starts with a digit no longer blanks the page, and the
    contents list highlights the current section on every page.
  - A link to a section of another page scrolls to that section.
  - Search recovers from a failed load the next time it is opened. Results are no
    longer links, so they can't be opened in a new tab from the list.
  - Copy buttons no longer break the page where the browser gives no clipboard
    access, such as plain http on a local network.
  - Tabs can be moved between with the arrow keys.
  
  `wiki check` rejects two tabs with the same label in one `Tabs`: rename one. It no longer
  reads a code block in a list or a quote as prose, and gives the right line for a
  problem in one.
- Updated dependencies [[`dc67c67`](https://github.com/EthanShoeDev/shoemaker/commit/dc67c67b33dac22e1b8cffc999c015a89031db78), [`00c9390`](https://github.com/EthanShoeDev/shoemaker/commit/00c93906a411654b2d617837a3ccb25f782e4e4e), [`442aed0`](https://github.com/EthanShoeDev/shoemaker/commit/442aed08e9fab16247af419f3915aaee3b18808c)]:
  - shoemaker-alchemy@0.2.21

## 0.2.20

### Patch Changes

- [`05d7e2a`](https://github.com/EthanShoeDev/shoemaker/commit/05d7e2ae2875191e69c19eb84c70d64341398651) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - A project wiki. `shoemaker-wiki` keeps Markdown pages in `wiki/`, checked by
  `wiki check` (frontmatter, directives, links to pages, headings and repo
  files, status markers, board thread ids, prose about how a page was written,
  pages whose `sources` changed since their `verified` commit, code fence
  options, diagrams, file trees and the `wiki/llms.txt` catalog), and renders
  them as a prerendered Effect UI site, served by `wiki dev` and built by
  `wiki build`. The site is styled with Tailwind CSS in light and dark, with
  a Ctrl+K search dialog, collapsible sidebar groups, contents that follow the
  reader, previous and next, each page's last commit date and a menu on a
  phone; `theme: { accent }` in `wiki/wiki.config.ts` sets its color. Pages
  get Starlight's components as directives (`Aside`, `Steps`, synced `Tabs`,
  `Details`, `Cards`, `LinkCard`, `FileTree`, `Badge`, `Icon`,
  `LinkButton`), framed code blocks with titles, line and text marks, diffs
  and a copy button, and Mermaid diagrams drawn at build time; `/wiki/guide/`
  shows each one. `Wiki` in
  `shoemaker-wiki/alchemy` deploys the site to Cloudflare from the stack,
  private behind Cloudflare Access unless `visibility: 'public'`.
  
  `wiki: { hosting: 'local' | 'cloudflare', visibility?, domain? }` in
  `shoemaker.config.ts` (or `init --wiki`) makes sync seed `wiki/index.md`,
  `status.md`, `map.md`, `lessons.md` and `llms.txt`, add `shoemaker-wiki` and
  the `wiki:dev`, `wiki:build`, `wiki:check` and `wiki:catalog` scripts, run
  `wiki:check` in `lint:check` and `wiki:catalog` in `lint`, write the `wiki`
  skill and give AGENTS.md a wiki region. A new repo with `hosting:
  'cloudflare'` gets `Wiki` in its seed `alchemy.run.ts`, its allow list in
  `Secret.all` when private, and the board beside it when the repo already
  depends on `shoemaker-board`.
  
  The board's web app opens a thread at `?thread=<id>`, on whatever channel
  holds it, after sign-in; each thread has a Link to its address.
  
  Existing repos: add the `wiki` key and run `bun run shoemaker:sync` and
  `bun install`. Sync never rewrites `alchemy.run.ts`, so a hosted wiki and a
  hand-built docs site need these steps:
  
  1. For `hosting: 'cloudflare'`, edit `alchemy.run.ts`: import
     `{ Wiki, WikiAllowedEmails }` from `shoemaker-wiki/alchemy`, add
     `const wiki = yield* Wiki({ root: import.meta.dirname })` to the stack's
     program (with `visibility: 'public'` or `domain: '<host>'` if the config
     sets them, and `boardAppUrl: board.appUrl` if the stack declares the
     board), return `wiki: wiki.url`, and, for a private wiki in a repo with
     `secrets: 'infisical'`, add `{ WikiAllowedEmails }` to the
     `Secret.all([...])` list. Then set the allow list for each stage, as
     comma-separated emails on standard input
     (`printf 'a@example.com,b@example.com' | bun run secrets:set WIKI_ALLOWED_EMAILS --stage prod`),
     and do the one-time Zero Trust setup in `shoemaker-wiki`'s README.
  2. If the repo has a docs site of its own, move each page into `wiki/` at the
     same path under the docs root (`docs/guide/setup.md` becomes
     `wiki/guide/setup.md`, a folder's landing page becomes its `index.md`).
     Give each page `title` and `description` frontmatter; replace sidebar
     settings with `order` and `label`, and drop every other field.
  3. Rewrite links: a link to another page becomes its relative file
     (`./setup.md#install`) or its address with a trailing slash
     (`/guide/setup/`), and a link into the code becomes a relative path to
     the file (`../../src/cache.ts`). `bun run wiki:check` lists every link
     that still points nowhere.
  4. Replace status badges (emoji or styled spans) with status markers:
     `:Status[done]{date="2026-12-21"}`, using `done`, `building`, `blocked`,
     `dropped`, `idea`, `proposed`, `approved` or `partial`, dated when the
     state last changed (`git log -- <file>` shows when).
  5. Replace the site's components with directives: `Aside`, `Steps`, `Tabs`,
     `Details`, `Cards`, `LinkCard`, `FileTree`, `Badge`, `Icon` and
     `LinkButton` cover the usual ones, and code fences take `title`, line
     marks and `diff` with `lang` (the site's `/wiki/guide/` page shows each).
     A `mermaid` fence becomes a diagram; `bun run wiki:check` names any it
     can't draw. For anything else, define a
     directive in `wiki/wiki.config.ts` with `defineWiki` and `directive`, as
     `shoemaker-wiki`'s README shows.
  6. Run `bun run wiki:catalog`, then `bun run wiki:check` until it passes, and
     compare the pages in `bun run wiki:dev` with the old site.
  7. Delete the old site: its folder, its scripts and dependencies, and its
     resource in `alchemy.run.ts`. Removing the resource destroys the deployed
     site on the next deploy, so do it in the same change that deploys the
     wiki. Run `bun run shoemaker:sync` and `bunx shoemaker doctor`.

- [`46c646b`](https://github.com/EthanShoeDev/shoemaker/commit/46c646bd6b5264815a562ee26b4b915851581d15) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Shorter agent instructions. The generated `AGENTS.md` drops general advice, the
  `git stash` ban and repeated rules, and `sync` rewrites its regions. What only
  some tasks need moved out of it: defining and publishing secrets to a new
  `secrets` skill (written with `secrets: 'infisical'`), and importing an MCP
  server or skill to shoemaker's README. The `wiki` skill no longer asks for an
  `AGENTS.md` line per lesson.
  
  `api-design` and `first-principles` are no longer written by default. `sync`
  deletes the copies it wrote unless they were edited. To keep them, set
  `skills: { 'api-design': true, 'first-principles': true }` in
  `shoemaker.config.ts` before syncing.
- Updated dependencies []:
  - shoemaker-alchemy@0.2.20
