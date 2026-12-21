# Proposal

## Why

Ethan's projects keep needing a project wiki: one place that says what the
project is, what's done, what's planned and why, and that agents and people
both read and keep current. Today that knowledge is split. README.md holds
usage, `openspec/` holds requirements and archived proposals, commit messages
hold small decisions, and an agent's own memory (`~/.claude/...`) holds the
rest, where no other harness or machine sees it. One of Ethan's private
projects grew a docs site that worked: refined topic pages, a status page,
dated plans, build-checked links and directives. It was written by hand for
that one repo. Epic's
[UE 5.9 agent-swarm write-up](https://www.unrealengine.com/news/how-we-shipped-unreal-engine-5-9-for-the-web-with-an-agent-swarm)
names the same thing as what mattered most: "a wiki of pages that people and
agents can both edit, plus a message stream for agents". Shoemaker already has
the message stream (`shoemaker-board`); this change adds the wiki, as a
standard every shoemaker repo can turn on.

Ethan has also not loved the OpenSpec workflow. The wiki overlaps it
(topic pages ≈ specs, plan pages ≈ change proposals). This change does **not**
replace OpenSpec, and does not change the `openspec` feature. It builds the
wiki so it *could* take over that role later, and says what would have to be
true before anyone proposes that (design.md, "The wiki and OpenSpec").

## What Changes

- New package **`shoemaker-wiki`**: a wiki of Markdown pages in the repo's
  `wiki/` folder, rendered by an Effect UI site built on `effect/ui/html`'s
  Markdown (`Markdown`, `MarkdownParser`, `MarkdownVite`). No Astro, Starlight
  or MDX.
- Pages are **refined over time**, not appended to: the file path is the URL,
  the folder is the group, frontmatter is checked by a Schema. History lives in
  git and in dated status markers on the page.
- A fixed **directive vocabulary** (callouts with icons, steps, tabs whose
  choice syncs across the site, details, cards and link buttons, badges,
  icons, file trees with file-type icons, framed code with marked lines and
  diffs, Mermaid diagrams rendered at build time, typed status markers, board
  thread links) that a host can extend with islands of its own. An unknown
  directive, attribute or code-fence option fails the check.
- A **site on par with Starlight**, since it is the template every
  downstream repo gets: light, dark and auto themes, a search dialog on
  Ctrl+K, collapsible sidebar groups, a table of contents that follows the
  reader, previous and next links, the date a page last changed in git, a
  mobile menu and a splash home page. A host sets its accent color in
  `wiki/wiki.config.ts`.
- **`wiki check`**, a root check in `lint:check`: frontmatter, vocabulary,
  internal links and anchors, a prose check against process talk, the generated
  page catalog, and **source staleness**: a page that names the files it
  describes fails when they change after the commit it was last verified
  against.
- A **generated page catalog** (`wiki/llms.txt`), one line per page, that agents
  read first instead of loading every page.
- A **`wiki` skill**, written by sync when the repo depends on `shoemaker-wiki`,
  and an AGENTS.md region pointing agents at the catalog and making "update the
  page for what you changed" part of finishing a task.
- **Hosting as configuration**: `wiki.hosting` is `local` (dev server and
  static build only, nothing deployed) or `cloudflare`; a hosted wiki's
  `wiki.visibility` is `private` (behind Cloudflare Access) or `public`.
- **Board linkage**: a page can name a board thread (`:Thread[...]`), which
  renders as a link into the repo's board app when the board is configured.
  The board's web app gains a URL per thread for those links to land on.
  Live board islands on a page, and the Epic-inspired board additions
  (requests, evidence, activity, landing check), are explored in design.md and
  left to follow-up changes.
- This repo adopts its own wiki, and AGENTS.md's "README.md is the only prose
  doc outside `openspec/`" rule is rewritten to allow `wiki/`.

## Capabilities

### New Capabilities

- `project-wiki`: the page format, vocabulary, status markers, sources and
  verification, the catalog, and `wiki check`.
- `wiki-site`: rendering the wiki as an Effect UI site, search, and the
  `local` / `cloudflare` hosting and `private` / `public` visibility options.
- `wiki-board-links`: how wiki pages reference board threads and how those
  references render and are checked.

### Modified Capabilities

- `shared-agent-skills`: the catalog gains the wiki skill, written when the
  repo depends on `shoemaker-wiki`.
- `agent-instructions`: the generated AGENTS.md gains a wiki region.
- `agent-board`: the web app opens a thread from its URL, so a wiki page can
  link to one. It has no routing today.

## Impact

- New `packages/wiki` (`shoemaker-wiki`), published like `shoemaker-board`:
  the site, the vocabulary, the check, the `wiki` bin, `/alchemy` for the
  hosted site, and `skills/wiki`.
- `packages/cli`: `wiki` config key and its validation, a generator for the
  root scripts, the `wiki/` seed pages, the AGENTS.md region, the skill catalog
  entry, the infra stack's `Wiki` resource, an e2e preset, and `versions.ts`
  entries for any new dependency (Shiki, for build-time highlighting,
  beautiful-mermaid, for build-time diagrams, and Tailwind CSS with its
  typography plugin, which style the site).
- `effect/ui/html` Markdown is `@stability experimental` at Effect 4.2; the
  wiki moves with Effect like every other Effect UI surface here.
- A private hosted wiki needs a Cloudflare Zero Trust organization, a one-time
  manual step in the dashboard.
- Repos made by an older shoemaker gain nothing until they add `wiki` to their
  config and run `sync`.
- Docs: README.md (package table, config reference), the new package's
  README, and this repo's AGENTS.md.
