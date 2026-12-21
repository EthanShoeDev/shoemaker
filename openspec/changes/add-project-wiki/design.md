# Design

## Context

See proposal.md for why. What shapes the approach:

- **A working prototype exists.** One of Ethan's private projects runs a docs
  site that is the model for this: about 40 pages under one content folder, the
  path as the URL, flat frontmatter (`title`, `description`, `order`,
  `label`), directives (Aside, Steps, Tabs, Details, Cards, FileTree, plus
  project islands for charts, 3D replays and interactive explainers), a status
  page of milestones with dated badges, plan pages that open with "Status:
  approved <date>, building" and mark sections "decided <date>", and build
  checks for links and anchors, frontmatter, vocabulary and banned process
  phrases. It deploys as static files behind Cloudflare Access. It was built on
  Foldkit and `@foldkit/markdown`, which this repo has since retired for
  Effect UI.
- **Effect UI already has the parts.** `effect/ui/html` at the pinned Effect
  4.2.1 ships `Markdown` (a document as data and a `view` fold with overrides
  per node), `MarkdownParser` (strict and lenient parsers, line-numbered
  `ParseError`) and `MarkdownVite` (a Vite plugin that compiles `.md` imports
  at build time, checks frontmatter against a Schema, with rules by path, and
  checks island directives against their attribute schemas). It has the same
  shape as `@foldkit/markdown`, so the prototype's site ports almost line for
  line. It is `@stability experimental`.
- **`shoemaker-board`** is the agent message stream: channels, threads,
  claims under a lease, dependencies, follow-ups. Its web app is prebuilt and
  has no routing; it authenticates with `HttpOnly`, `SameSite=Strict` cookies
  on its own origin; its identity check can be replaced (agent-board spec).
- **The repo's rules:** generated output deterministic, zero warnings, a
  convention ships with a check, agent tooling project-local, Effect-only
  stack, low standing cost for side projects, and `sync` never rewrites seed
  files, so anything that must keep improving belongs in a package.

## Goals / Non-Goals

**Goals:**

- One wiki format every shoemaker repo can turn on, which agents and people
  both maintain, and which checks itself.
- Moving the private project's site onto the package is a port, not a
  rewrite.
- Hosting and visibility are config, and the cheapest option deploys nothing.
- The wiki and the board refer to each other by id from day one.

**Non-Goals:**

- Generating pages from code. No model runs in any wiki command.
- Replacing OpenSpec, or changing `features.openspec`.
- Live board data on wiki pages, and the board features Epic's write-up asks
  for. Both are explored below and left to follow-up changes.
- Hosting anywhere but Cloudflare.
- MDX-style JavaScript in pages.

## Decisions

### 1. Effect UI's Markdown, not Astro/Starlight or MDX

The site is an Effect UI app built with `MarkdownVite`; pages render through
`Markdown.view` with the wiki's node overrides and islands.

- *Starlight* gives search, a sidebar, a table of contents, highlighting and
  themes for free. It also adds Astro and a second UI stack to every repo
  that turns the wiki on, outside Effect, and its content checks are Zod
  schemas beside the repo's Effect Schemas. The wiki matches Starlight's
  reading experience and component set instead, as Effect UI views and
  directives (Decision 12).
- *MDX* (Astro or React) makes each page a program: imports, expressions,
  arbitrary components. For pages agents keep rewriting, a closed vocabulary
  is better. Islands give the same power, declared once in code with Schema
  attributes, and a typo fails the build instead of rendering nothing. Pages
  stay plain Markdown that GitHub, editors and agents read as text.
- Effect UI islands are full components with their own state, messages and
  requirements, so a future live board island is an ordinary child
  (`Component.provide`).

Cost: the API is experimental. It moves with the pinned Effect, and the e2e
preset builds a wiki, so a breaking release fails `bun run test`.

### 2. Pages are refined, not appended

A page states what is true now and is rewritten as that changes. History has
two homes: git (every edit, with its commit message) and dated status markers
inside pages (`:Status[approved]{date="2026-12-21"}`, "decided" markers on
sections).

- *Rejected: an append-only `log.md` plus immutable decision records*
  (Karpathy's LLM-wiki gist, MADR, log4brains). An append-only log reads like
  a transcript, and immutable records accumulate entries that contradict the
  current state. Ethan wants a wiki that is refined over time. What's kept
  from that research: dated markers, and replacing a section's text while
  `git log -p` keeps what it said.

### 3. Agents write pages; nothing generates them

Pages are written by people and agents in the course of the work. The
package supplies the format, checks, a skill and an AGENTS.md region.

- *Rejected: generating from code* (DeepWiki-Open, OpenDeepWiki, Google Code
  Wiki, FSoft CodeWiki, OpenWiki's generator). Reported failures are
  consistent: an invented build system for LibreOffice, install paths that
  don't exist, most details wrong for Scala and LLVM, bug reports filed from
  generated content, diagrams that don't match code. Generation also costs
  model calls, breaks determinism and has no history: the "why" can only be
  written when the decision is made.

### 4. Content in `wiki/`; the site lives in the package

Pages live in `wiki/` at the repo root, where agents find them. The site (Vite
config, entry points, layout, views, search, standard directives) ships
inside `shoemaker-wiki` and runs through its `wiki` bin (`wiki dev`,
`wiki build`, `wiki check`, `wiki verify`, `wiki status`, `wiki catalog`).
The host owns only its pages and an optional `wiki/wiki.config.ts` declaring
its own directives (Schema attributes and a view) and extra banned phrases.

- *Rejected: a new app kind `wiki` with generated starter sources.* Sync never
  rewrites starter files, so every repo would freeze at the site it was
  generated with. In a package, improvements arrive by version bump, as
  `shoemaker-board`'s do.
- The Cloudflare deploy reuses what `effect-ui` apps already do: a Worker
  serving the prerendered client assets.

### 5. Sources and a verified commit, per page

A page may list `sources` (paths or globs) and the commit it was last
`verified` against. `wiki check` asks git whether any matching tracked file
changed since that commit (`git diff --name-only <verified>..HEAD -- <sources>`)
and fails if so. `wiki verify <page>` rewrites only the `verified` line.

- From OpenWiki's grounded claims, which cite `repo://path#L40-L82` with the
  evidence version they saw and recheck on change. *Deferred: claims per
  sentence in sidecar files* (`.claims/`). Page granularity is enough to catch
  drift; per-claim citations are a later step if pages turn out too coarse.
- A changed source fails the check rather than warning (zero warnings). That
  is deliberate: it makes "update the page" part of landing the code change.
  The cost is noise if sources are drawn too wide, so the skill tells agents to
  list the few files a page actually describes.
- CI needs history: the generated workflow fetches full history when the repo
  has a wiki. An unknown commit fails with a fix.

### 6. A generated catalog, committed

`wiki/llms.txt` lists the home page, then every page grouped and ordered as
the sidebar, one line each with its address, title and description. `wiki
catalog` writes it, `lint` runs that, and `wiki check` fails on drift. The
site serves it at `/llms.txt`.

- From Karpathy's `index.md` (read the catalog, then only the pages you need)
  and OpenWiki's managed AGENTS.md pointer. This avoids the Cline Memory Bank
  failure of loading every file on every task.
- Committed, not built, so an agent reads it offline from a fresh checkout.
  Generated from frontmatter only, so it is deterministic.

### 7. Typed status markers and a report that never fails

The private site used an emphasis convention (`*🟢 done*`) that nothing
checks. Here `:Status[<state>]{date=...}` is an inline island with a fixed
state set, rendered as a badge. `wiki status` lists every marker by state.
Age is reported, not enforced: a check that reads the clock would make the
same commit pass one day and fail the next.

### 8. Search and highlighting at build time

The build already holds every page as a parsed document, so it emits a
compact index (titles, headings, text) and the browser searches it, as the
private site did. Code blocks are highlighted by Shiki at build time through
the `CodeBlock` override; Shiki is pinned in `versions.ts`. *Considered:
Pagefind* indexes built HTML with any framework, but adds a binary step for
what the parsed documents already give. The search opens as a dialog from
the header or on Ctrl+K (⌘K), and the keyboard moves through its results.

### 9. The prose check

Banned phrases (the assistant's name, "the user", another session, a review
round) come from the private site, where they kept pages about the project
rather than about how they were written. Text inside inline code and code
blocks is exempt. A repo can add patterns in `wiki/wiki.config.ts`.

### 10. Hosting and visibility config

```ts
wiki:
  | { hosting: 'local' }
  | {
      hosting: 'cloudflare';
      visibility?: 'private' | 'public'; // default 'private'
      domain?: string;
    };
```

- `local`: `wiki:dev` and `wiki:build` only. Costs nothing, needs no account.
  The right default for a public repo, whose `wiki/` is already public on
  GitHub.
- `cloudflare` + `public`: a Worker with static assets. Idle cost is zero.
- `cloudflare` + `private`: the same Worker behind a Cloudflare Access
  application and an allow policy, declared in the stack with
  `@alchemy.run/cloudflare`'s `Access` resources. Allowed emails are read at
  deploy from the repo's secrets manager (a secret definition sync adds), so
  no email lands in a tracked file. A Zero Trust organization (Free plan) is a
  one-time manual step, documented in the package README.
- Visibility hides the *site*. In a public repo, `wiki/` is public in git
  whatever the config says. The README says so next to the option.
- `domain` follows `effect-ui` apps: `prod` binds it, other stages
  `<stage>.<domain>`.

### 11. Seed pages and the guide

Sync writes once: `wiki/index.md` (what the project is), `wiki/status.md`
(milestones with status markers), `wiki/map.md` (repository map) and
`wiki/lessons.md` (see below), plus `wiki/llms.txt`. The guide to writing
pages (vocabulary, links, sources, statuses) is a page the site serves from
the package at `/wiki/guide/`, so it stays current as the vocabulary changes,
and the skill points to it. The guide shows every directive rendered beside
its source, so it doubles as the gallery of what a page can use.

Plan pages live under `wiki/plans/`, opening with a status marker. People
approve plans; the skill tells agents to propose and never to mark their own
plan `approved`.

### 12. Starlight's components and chrome, as directives and views

The wiki is the template every downstream repo gets, so it matches what
Starlight gives out of the box, built from Effect UI views:

| Starlight | Wiki |
| --- | --- |
| `Aside` (type, title, icon) | `:::Aside{type title icon}` |
| `Badge` (variant, size) | `:Badge[text]{variant size}` |
| `Card` (icon), `CardGrid` (stagger) | `:::Card{title icon}`, `::::Cards{stagger}` |
| `LinkCard` | `::LinkCard{title href description}` |
| `LinkButton` (variant, icon) | `:LinkButton[label]{href variant icon}`, inline so buttons share a line |
| `Steps` | `:::Steps` around an ordered list |
| `Tabs` (syncKey), `TabItem` (icon) | `::::Tabs{syncKey}`, `:::Tab{label icon}` |
| `FileTree` | `:::FileTree` around a bulleted list |
| `Icon` | `:Icon{name}` |
| Expressive Code | code-fence options (below) |

- **Code fences.** The fence's info string after the language is part of the
  closed vocabulary: `title="…"` (an editor frame), `{1,3-5}` (marked
  lines), `ins={…}` and `del={…}`, `"text"` (marked text), and
  `lang="…"` on a `diff` fence, which highlights the code under the `+`/`-`.
  `sh`, `bash`, `shell` and `console` get a terminal frame. Every block has
  a copy button. Any other option fails `wiki check`.
- **File trees** follow Starlight's syntax: a nested list is a folder's
  contents, a trailing `/` marks a folder, **bold** highlights an entry,
  text after the name is a comment, `...` is a placeholder. Icons follow the
  file type, and folders collapse.
- **Icons** are a fixed set of inline SVG paths in the package, with no icon
  font or CDN. An unknown name fails `wiki check`.
- **Styling is Tailwind CSS.** The views carry utility classes, and page
  prose is styled by the typography plugin (`prose`); a directive opts out
  with `not-prose`. The only stylesheet is the Tailwind entry: the theme's
  tokens and a `dark` variant, no hand-written component CSS. Tailwind and
  the plugin are pinned in `versions.ts` beside Shiki.
- **Theme.** A light and a dark variant of Starlight's look (an accent with
  a low and a high shade over a gray scale). The reader picks light, dark or
  auto; the choice is stored in `localStorage` and applied by a small script
  in the document head before the page paints. The `dark` variant matches
  that choice, or the operating system's preference when there is none, so
  with scripts off the system decides. Shiki's two themes and the diagrams
  follow it. A host sets `theme: { accent }` in `wiki/wiki.config.ts`; the
  other shades are mixed from it.
- **Chrome.** A header with the title, the search button and the theme
  select; sidebar groups that collapse; a table of contents that highlights
  the heading being read; previous and next links in sidebar order; the
  date of the page's last commit; a menu button and a collapsed table of
  contents on a phone. The home page opens with a hero made from its title
  and description, so no frontmatter is added; its actions are
  `LinkButton`s and `Cards` in the page.
- *Not taken:* MDX components, Expressive Code's plugins, line numbers,
  collapsible code sections, an edit link (it needs the repo's URL), and
  translations.

### 13. Mermaid diagrams, rendered at build time

A ` ```mermaid ` fence is a diagram. GitHub renders the same fence, so a page
reads the same in the repo as on the site. The build renders each one to
SVG with beautiful-mermaid, which needs no DOM: flowcharts, sequence, state,
class and ER diagrams, and XY charts. Its colors are the theme's CSS
variables, so a diagram follows light and dark with no script. The SVG
becomes elements through `h`, never raw HTML, with its web-font import
dropped and its ids prefixed per diagram so two diagrams on a page don't
share markers. `wiki check` renders every fence and fails, with the file and
line, on one that doesn't render. *Considered:* `mermaid` itself (16 MB, and
it needs a browser's DOM, either in the reader's browser or a headless one
at build time), and D2 (17 MB of WASM, and GitHub doesn't render it).

## Lessons from Epic's UE 5.9 swarm

From [How we shipped Unreal Engine 5.9 for the web with an agent swarm](https://www.unrealengine.com/news/how-we-shipped-unreal-engine-5-9-for-the-web-with-an-agent-swarm)
(9 December 2026). Their knowledge base gave "each team a wiki of pages that
people and agents can both edit, plus a message stream for agents", holding
three things:

| Epic | Here |
|---|---|
| An onboarding page every agent read first: standing rules, who may submit what, a folder ownership table | AGENTS.md (with its new wiki region) and `wiki/llms.txt` |
| Pages for shared state: decisions, the work board, device bench guides, write-ups of what had been learned | Topic pages, `status.md`, `plans/`, guides; the work board is `shoemaker-board` |
| The message stream: "starting" and "landed" notes, typed requests with deadlines, every message signed "(Claude, for <name>)" | `shoemaker-board` threads (see the next section) |
| A lessons log with eleven entries: what an agent got wrong, how it was caught, the fix, and the doc change meant to stop it | `wiki/lessons.md`. Each entry ends with the rule it added: an AGENTS.md line, a lint rule or a check |
| A bot copied decisions made in Slack onto the decisions page | Decisions made in chat with an agent go into the page they change, by the skill's rule |

What carries over:

- **Rules grew from mistakes.** "Fix it, never disable it" went onto the
  onboarding page after agents turned features off to get the build green.
  The lessons page keeps that loop.
- **Claims need evidence.** "Verified on iPhone" was desktop Chrome with an
  iPhone user agent, and corrections reached about 7% of posts. Pages link to
  evidence (run outputs, tests, commits) rather than restating it, and
  `sources`/`verified` make "this page matches the code" checkable.
- **Two channels for decisions cost a hop.** People decided in Slack and
  agents read the stream. Keeping decisions in one place (the page) and
  linking the thread they came from avoids that hop.
- **Skills had to be tested from scratch to stay useful**, and agents didn't
  find tools until a skill pointed at them. The wiki skill points at
  `wiki status`, `wiki check` and the catalog explicitly.

## Lessons from open-source wiki projects

| Idea | From | Here |
|---|---|---|
| Claims cite source ranges and the version they saw; changed evidence marks them stale | LangChain OpenWiki | Adopted per page (Decision 5); per claim deferred |
| A catalog read first; AGENTS.md points to it | Karpathy's LLM-wiki gist, OpenWiki | Adopted (Decision 6) |
| The wiki is a map that links to sources (a gist commenter's test: wiki alone 0.64, chunk retrieval 0.72, wiki plus its cited sources 0.79) | Karpathy gist discussion | Skill rule: link evidence, don't copy numbers |
| Lint for broken links, orphans, missing frontmatter, stale claims | Karpathy gist, wiki-skills | Adopted, deterministic only. Contradiction-finding needs a model, so it belongs in a skill, never in the check |
| Write-back is enforced, not hoped for | wiki-skills, Cline Memory Bank | AGENTS.md region plus a staleness check that fails |
| Answers worth keeping are filed back as pages | Karpathy gist | Skill rule |
| Human-owned intent kept apart from agent-maintained pages | OpenWiki `INSTRUCTIONS.md` | Plans' approval is human-only; the guide ships in the package |
| Updates land as reviewed PRs | Mintlify Autopilot, OpenWiki CI | Wiki edits ride in the same commit or PR as the code |
| Status and trust fields in frontmatter | Open Knowledge Format (OpenWiki) | Status markers inline instead; `verified` in frontmatter |
| Append-only `log.md`; immutable decision records | Karpathy gist, MADR, log4brains | Rejected (Decision 2) |
| Generated wikis | DeepWiki-Open, OpenDeepWiki, Code Wiki, CodeWiki, RepoAgent | Rejected (Decision 3) |
| A global memory store | Basic Memory | Rejected: agent tooling stays project-local |

Failure modes to design against: confident hallucination, "documentation
theater" (dry, slightly wrong pages), errors that compound when later edits
build on a wrong claim, duplicate pages under different titles, agents that
ignore the wiki unless forced, and tools that went quiet within two years
(RepoAgent, log4brains, adr-tools) while their plain formats outlived them.
Plain Markdown with a small checked vocabulary is the hedge against the last.

## The wiki and the board

### Where they overlap

Epic kept both in one service. Here they are two products with different
lifetimes:

- **The board** holds what's live for minutes to days: who holds what, "starting"
  and "landed" notes, hand-offs, follow-ups. It needs a deploy, and it is
  cheap while idle.
- **The wiki** holds what stays true for months: what the project is, its
  state, its plans and what was learned. It needs no deploy.

A decision usually starts as a board conversation and ends as a page edit.
The link between them is ids: a page names the thread (`:Thread[...]`), and the
thread gets a `wiki=/plans/x/` label. Both are conventions the skills teach.

### In this change

- `:Thread[label]{id=...}` references, checked offline (wiki-board-links spec).
- The board's web app gains an address per thread (agent-board delta), so a
  reference opens the thread. The hosted wiki learns the board app's URL from
  the stack when both deploy together, and a local wiki from `BOARD_APP_URL`.

### Explored, for follow-up changes

1. **Live board islands** (`::BoardTasks{channel="..."}`,
   `::BoardThread{id="..."}`) showing a plan's tasks on its page. The block is
   auth: the board's cookies are `SameSite=Strict` on its own origin.
   Options:
   - (a) The wiki Worker mounts the board's API under `/board/` through a
     service binding (product-composition already requires products to serve
     under any prefix), and people sign in on the wiki's origin.
   - (b) For a private wiki, Cloudflare Access's identity becomes the board
     actor through the board's replaceable identity check: one sign-in for
     both.
   - (c) A local wiki's dev server proxies to the board with the developer's
     `BOARD_TOKEN`.

   Prefer (b) for hosted private wikis and (c) locally. Public wikis show no
   live board data.
2. **The board features Epic asked for**, each its own change:
   - requests with an owner and a deadline, answered by any reply that
     references them, plus an "owed by me" query;
   - evidence entries posted by tools rather than agents, such as a hook or CI
     posting "landed <sha>", with an approval that counts only for the exact
     revision it was given on;
   - a recent-activity read across channels for session start, so an agent
     sees what landed and what is about to;
   - a landing check against open "starting" notes on the same paths. Epic
     found long area claims went unused and that collisions are caught at
     landing.
3. **A plan's channel.** A plan page names a board channel, and its tasks
   live there. `wiki status` stays offline, so task counts would show only in
   a live island.
4. **Rejected: the board app hosting the wiki.** The board's web app ships
   prebuilt, and each host's pages differ, so it would have to parse Markdown
   at runtime and every wiki would need a board deploy. That breaks local
   hosting and the low-cost default. Co-hosting stays possible through
   option 1(a).
5. **Git-backed tasks** (Beads keeps tasks as JSONL in git with hash ids) are
   an alternative to the board for repos that never deploy. Not pursued here;
   noted because a plan's checklist on its page covers the same need with
   no infrastructure.

## The wiki and OpenSpec

Ethan has not loved the OpenSpec workflow. This change records that and keeps
both, without deciding a replacement.

How the wiki maps onto OpenSpec:

| OpenSpec | Wiki |
|---|---|
| `openspec/specs/<capability>` (requirements as they are now) | Topic pages, refined |
| A change: `proposal.md`, `design.md`, `tasks.md`, delta specs | A plan page under `wiki/plans/` with a status marker, and its tasks as a checklist or board tasks |
| Archive, then syncing deltas into specs | The plan reaches `done`; what it taught is folded into topic pages; git keeps the rest |
| `openspec validate` | `wiki check` |

What OpenSpec gives that the wiki doesn't yet:

- requirements and WHEN/THEN scenarios that map to tests;
- a reviewable delta (what this change does to the requirements) separate
  from the narrative;
- an archive of every proposal in one place;
- a validator and skills that walk an agent through the steps.

**Before anyone proposes a replacement**, these should be true:

1. This repo has used the wiki for real work, including several plans
   written as plan pages instead of OpenSpec changes.
2. There is an answer for scenarios. A checked `Scenario` directive on topic
   pages is one, kept only where a scenario maps to a test.
3. A plan's "what changes" is reviewable, possibly as just the diff of the
   topic pages in the plan's PR.
4. There is a migration for this repo's specs and archive, and for generated
   repos with `features.openspec`.

What specifically grates about the workflow is still open. The likely
candidates: four artifacts per change, the delta and archive steps, and
WHEN/THEN for everything. Naming it would keep the wiki from rebuilding it.

While both exist, this repo keeps requirements in `openspec/specs` and puts
narrative in the wiki: the repository map, status, lessons and the history of
why. AGENTS.md says which goes where.

## Risks / Trade-offs

- [Effect UI Markdown is experimental and may change between Effect releases]
  → It moves with the pinned Effect; the e2e preset builds a wiki and runs
  `wiki check`, so a breaking release fails `bun run test` before a release.
- [The staleness check fails often, and agents re-verify without reading]
  → `sources` lists only the files a page describes. The skill requires
  reading the diff first. `wiki verify` changes one visible frontmatter line,
  so reviewers see it.
- [Shallow CI clones can't resolve `verified`] → The generated CI fetches full
  history for a repo with a wiki. A missing commit fails with a fix, never a
  silent pass.
- [Docs rot anyway; Ethan avoids docs folders for this reason] → Checks for
  links, sources and the catalog. The AGENTS.md rule makes page updates part of
  "done". `wiki status` exposes forgotten plans.
- [The wiki duplicates README or specs] → The README stays install and usage,
  specs stay requirements. Pages link to both instead of restating them.
- ["Private" misread as hiding a public repo's pages] → README and the config
  comment say visibility applies to the site only.
- [Access needs manual Zero Trust setup] → It is a one-time step, documented.
  The deploy fails, naming what's missing.
- [A search index of every page grows the bundle] → It is loaded lazily on
  first search.
- [beautiful-mermaid is young (1.x, first released January 2026) and covers
  part of Mermaid] → It is pinned in `versions.ts`. A diagram type it can't
  render fails `wiki check`, naming the supported types, instead of
  rendering wrong, and the fence still renders on GitHub.

## Migration Plan

- New repos and existing ones opt in by adding `wiki` to `shoemaker.config.ts`
  and running `sync`. Nothing changes for repos without it.
- This repo: `wiki: { hosting: 'local' }`, seed pages filled in (map, status,
  lessons), and AGENTS.md's "README.md is the only prose doc outside
  `openspec/`" rule rewritten to name `wiki/` and what belongs there.
- The private project's site moves by hand. The changeset carries numbered
  steps an agent can follow:
  1. Move the content folder to `wiki/`.
  2. Rewrite site-absolute links.
  3. Turn emoji badges into `:Status` markers.
  4. Move its project islands into `wiki/wiki.config.ts`.
  5. Delete the old site code.
- Rollback: remove the `wiki` key and run `sync`. Seed pages stay as the
  repo's files.

## Open Questions

- Should an `approved` marker bind to a revision (Epic: an approval "only
  counts for the exact revision it was given on")? A `rev` attribute is
  possible later without changing this change's checks.
- Whether per-claim citations (OpenWiki's sidecars) are worth it after a few
  months of per-page sources.
