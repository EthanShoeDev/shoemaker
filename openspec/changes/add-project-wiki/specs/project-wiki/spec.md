# Spec Delta

## Purpose

A project wiki kept as Markdown pages in the repo, refined over time by people and agents, with checks that keep its links, vocabulary and claims about the code from going stale.

## ADDED Requirements

### Requirement: Pages live in the wiki folder and their path is their address
A repo with a wiki SHALL keep its pages as `.md` files under `wiki/`. A page's path SHALL be its address (`wiki/gpu/design.md` is `/gpu/design/`), its first folder its group, and `wiki/index.md` the home page.

#### Scenario: Nested page
- **WHEN** a repo has `wiki/training/scaling.md`
- **THEN** the site serves it at `/training/scaling/`, in the `training` group

#### Scenario: Home page
- **WHEN** a repo has `wiki/index.md`
- **THEN** the site serves it at `/`

### Requirement: Page frontmatter is checked
Every page SHALL have frontmatter with `title` and `description`, and MAY have `order`, `label`, `sources` and `verified`. A missing required field or an unknown field SHALL fail `wiki check`, naming the file.

#### Scenario: Unknown field
- **WHEN** a page's frontmatter has `author: x`
- **THEN** `wiki check` fails, naming the file and the field

#### Scenario: Missing description
- **WHEN** a page has a `title` and no `description`
- **THEN** `wiki check` fails, naming the file

### Requirement: The Markdown vocabulary is closed
Pages SHALL use CommonMark plus GFM tables, strikethrough and task lists, and the wiki's directives. Raw HTML, an unknown directive, an unknown attribute or an attribute value its schema rejects SHALL fail `wiki check` with the file and line.

#### Scenario: Raw HTML
- **WHEN** a page contains `<div>`
- **THEN** `wiki check` fails with the file and line

#### Scenario: Directive typo
- **WHEN** a page uses `:::Asside{type="note"}`
- **THEN** `wiki check` fails with the file and line, naming the unknown directive

#### Scenario: Bad attribute value
- **WHEN** a page uses `:::Aside{type="loud"}`
- **THEN** `wiki check` fails with the file and line

### Requirement: The wiki has standard directives
The vocabulary SHALL include callouts (`Aside`, with an optional icon), numbered steps (`Steps`), tabs (`Tabs` with an optional `syncKey`, `Tab` with an optional icon), collapsible sections (`Details`), card grids (`Cards` with an optional `stagger`, `Card` with an optional icon, `LinkCard`), link buttons (`LinkButton`), badges (`Badge`, with a variant and a size), icons (`Icon`), file trees (`FileTree`) and status markers (`Status`). An icon SHALL be named from the wiki's built-in set.

#### Scenario: Callout renders
- **WHEN** a page has `:::Aside{type="caution" title="Heads up"}` around a paragraph
- **THEN** the site renders a caution callout titled "Heads up" holding the paragraph

#### Scenario: Unknown icon
- **WHEN** a page uses `:Icon{name="rocketship"}`
- **THEN** `wiki check` fails with the file and line

#### Scenario: Synced tabs
- **WHEN** two `Tabs` on the site share `syncKey="pm"` and the reader picks the `Bun` tab in one
- **THEN** the other shows `Bun` too, and so does a `Tabs` with that key on the next page opened

### Requirement: File trees show structure
A `FileTree` SHALL hold one bulleted list. A nested list SHALL be a folder's contents and a name ending in `/` a folder; a **bold** name SHALL be highlighted, text after the name SHALL be a comment, and `...` SHALL be a placeholder. Each entry SHALL show an icon for its type, and a folder SHALL collapse. Any other content SHALL fail `wiki check` with the file and line.

#### Scenario: Highlighted file with a comment
- **WHEN** a `FileTree` lists `src/` holding `**cli.ts** the entry point`
- **THEN** the site renders a folder `src` holding a highlighted `cli.ts` with a TypeScript icon and the comment "the entry point"

#### Scenario: Not a list
- **WHEN** a `FileTree` holds a paragraph
- **THEN** `wiki check` fails with the file and line

### Requirement: Code blocks take a frame and markers
After its language, a code fence SHALL accept `title="…"` (an editor frame with that title), line ranges such as `{1,3-5}`, `ins={…}` and `del={…}`, quoted text to mark, and on a `diff` fence `lang="…"`, which highlights the code under its `+` and `-` markers. `sh`, `bash`, `shell` and `console` fences SHALL render in a terminal frame. Every code block SHALL have a copy button. Any other option SHALL fail `wiki check` with the file and line.

#### Scenario: Titled block with a marked line
- **WHEN** a page has a ` ```ts title="src/cli.ts" {2} ` fence
- **THEN** the site renders it highlighted in a frame titled `src/cli.ts`, with its second line marked

#### Scenario: Unknown option
- **WHEN** a fence reads ` ```ts wrap=true `
- **THEN** `wiki check` fails with the file and line

### Requirement: Mermaid diagrams render at build time
A ` ```mermaid ` fence SHALL render as a diagram: SVG in the built HTML, shown with scripts disabled, in the colors of the theme being read. A fence that does not render SHALL fail `wiki check` with the file and line.

#### Scenario: Flowchart without scripts
- **WHEN** a page has a `flowchart LR` fence and its built HTML is opened with JavaScript disabled
- **THEN** the diagram is shown

#### Scenario: Unsupported diagram
- **WHEN** a page has a `pie` fence
- **THEN** `wiki check` fails with the file and line, naming the supported diagram types

### Requirement: A host can add directives of its own
A host SHALL be able to declare its own directives, each with an attribute schema and a view, in a file the host owns. `wiki check` SHALL accept them and the site SHALL render them as islands, with state of their own.

#### Scenario: Host chart
- **WHEN** the host declares `Chart` with a required `run` attribute and a page uses `::Chart{run="main-1v1"}`
- **THEN** `wiki check` passes and the site renders the host's chart in its place

#### Scenario: Host directive without its attribute
- **WHEN** a page uses `::Chart` without `run`
- **THEN** `wiki check` fails with the file and line

### Requirement: Internal links and anchors resolve
Every link from one page to another SHALL point to an existing page, and every anchor to an existing heading of that page. A broken one SHALL fail `wiki check` with the file and line. Links to files outside `wiki/` SHALL resolve to files git tracks.

#### Scenario: Broken anchor
- **WHEN** a page links to `/training/scaling/#nope` and that page has no such heading
- **THEN** `wiki check` fails with the file and line

#### Scenario: Link to a deleted source file
- **WHEN** a page links to `../packages/cli/src/old.ts` and that file was deleted
- **THEN** `wiki check` fails with the file and line

### Requirement: Status markers are typed and dated
A status marker SHALL be written `:Status[<state>]{date="YYYY-MM-DD"}`, with a state of `idea`, `proposed`, `approved`, `building`, `done`, `partial`, `blocked` or `dropped`. Any other state, or a date that is not a real calendar date, SHALL fail `wiki check`.

#### Scenario: Valid marker
- **WHEN** a plan page has `:Status[approved]{date="2026-12-21"}`
- **THEN** `wiki check` passes and the site renders an "approved 2026-12-21" badge

#### Scenario: Unknown state
- **WHEN** a page has `:Status[shipped]{date="2026-12-21"}`
- **THEN** `wiki check` fails with the file and line

### Requirement: The status report lists every marker
`wiki status` SHALL print every status marker with its page, the heading it sits under, its state and its date, grouped by state. It SHALL report and never fail on a marker's age.

#### Scenario: Plans in flight
- **WHEN** two pages carry `building` markers
- **THEN** `wiki status` lists both under `building` with their pages, headings and dates, and exits with status 0

### Requirement: A page's sources go stale when they change
A page MAY list `sources` (paths or globs git tracks) and the commit it was `verified` against. `wiki check` SHALL fail when a tracked file a source matches changed after that commit, naming the page and files, or when a source matches no file.

#### Scenario: Source changed
- **WHEN** a page lists `packages/board/src/**` verified at commit A, and a later commit changes `packages/board/src/board.ts`
- **THEN** `wiki check` fails, naming the page and `packages/board/src/board.ts`

#### Scenario: Source removed
- **WHEN** a page lists `packages/old/**` and no tracked file matches it
- **THEN** `wiki check` fails, naming the page and the source

#### Scenario: Unchanged sources
- **WHEN** no file a page's sources match changed after its `verified` commit
- **THEN** that page passes

### Requirement: Verifying a page records the current commit
`wiki verify <page>` SHALL set the page's `verified` to the current commit and change nothing else in the page. A page with `sources` and no `verified` SHALL fail `wiki check`.

#### Scenario: Re-verify after reading the diff
- **WHEN** a page fails for a changed source and `wiki verify` is run on it
- **THEN** its `verified` is the current commit and `wiki check` passes for it

### Requirement: Staleness needs the verified commit's history
When a page's `verified` commit is not in the local history, `wiki check` SHALL fail, naming the commit and saying to fetch more history, and SHALL NOT pass the page.

#### Scenario: Shallow clone in CI
- **WHEN** CI checks out one commit and a page is verified against an older one
- **THEN** `wiki check` fails, naming the commit and saying to fetch history

### Requirement: The catalog lists every page
`wiki/llms.txt` SHALL be generated from the pages: the home page first, then one line per page with its address, title and description, grouped and ordered as the site's navigation. `wiki check` SHALL fail when the file differs from what the pages generate.

#### Scenario: New page without regenerating
- **WHEN** a page is added and the catalog is not regenerated
- **THEN** `wiki check` fails, naming the catalog and the command that regenerates it

#### Scenario: Deterministic catalog
- **WHEN** the catalog is generated twice from the same pages
- **THEN** both files are byte-identical

### Requirement: Pages carry no process talk
`wiki check` SHALL fail on page text that is about how the page was written rather than about the project: naming the assistant, "the user", another agent session, or a review round. A repo MAY add patterns of its own.

#### Scenario: Assistant named
- **WHEN** a page says "Claude rewrote this section"
- **THEN** `wiki check` fails with the file and the matched phrase

#### Scenario: Inline code is exempt
- **WHEN** a page mentions `claude` only inside inline code
- **THEN** that page passes the prose check

### Requirement: The wiki check runs with the repo's checks
A repo with a wiki SHALL run `wiki check` in `lint:check`, locally and in CI, and SHALL have a root script that regenerates the catalog in `lint`.

#### Scenario: Broken link blocks CI
- **WHEN** a pushed commit adds a broken wiki link
- **THEN** CI's `lint:check` fails
