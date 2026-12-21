---
'shoemaker': patch
'shoemaker-wiki': patch
'shoemaker-board': patch
---

A project wiki. `shoemaker-wiki` keeps Markdown pages in `wiki/`, checked by
`wiki check` (frontmatter, directives, links to pages, headings and repo
files, status markers, board thread ids, prose about how a page was written,
pages whose `sources` changed since their `verified` commit, and the
`wiki/llms.txt` catalog), and renders them as a prerendered Effect UI site
with search, served by `wiki dev` and built by `wiki build`. `Wiki` in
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
   `Details`, `Cards`, `LinkCard` and `FileTree` cover the usual ones (the
   site's `/wiki/guide/` page shows each). For anything else, define a
   directive in `wiki/wiki.config.ts` with `defineWiki` and `directive`, as
   `shoemaker-wiki`'s README shows.
6. Run `bun run wiki:catalog`, then `bun run wiki:check` until it passes, and
   compare the pages in `bun run wiki:dev` with the old site.
7. Delete the old site: its folder, its scripts and dependencies, and its
   resource in `alchemy.run.ts`. Removing the resource destroys the deployed
   site on the next deploy, so do it in the same change that deploys the
   wiki. Run `bun run shoemaker:sync` and `bunx shoemaker doctor`.
