---
title: Writing the wiki
description: How pages are written, linked, sourced and marked with a status, every component they can use, and what wiki check enforces.
---

# Writing the wiki

The wiki is the Markdown pages in the repo's `wiki/` folder. They hold what
stays true for months: what the project is, where it stands, its plans and
what was learned. Short-lived coordination belongs on the board.

Read `wiki/llms.txt` first: it lists every page with its address and
description, so you open only the pages you need.

## Pages and addresses

A page's address is its path under `wiki/` without `.md`, and a folder's
`index.md` is the folder's address:

:::FileTree
- wiki/
  - **index.md** `/`
  - setup.md `/setup/`
  - plans/
    - index.md `/plans/`
    - caching.md `/plans/caching/`
  - llms.txt the catalog, which `wiki catalog` writes
  - wiki.config.ts the repo's own directives and theme
:::

Every page opens with frontmatter:

```yaml title="wiki/plans/caching.md"
---
title: Caching
description: One line that says what the page is for.
order: 2
label: Cache
sources: src/cache/**, src/config.ts
verified: 1a2b3c4
---
```

- `title` and `description` are required. The description is what
  `wiki/llms.txt` shows, so make it say when to read the page.
- `order` sorts a page within its group, and a folder's `index.md` `order`
  sorts the group. `label` replaces the title in the sidebar.
- `sources` and `verified` tie the page to the code it describes (below).

## Links

Link to a page by its address, `[Setup](/setup/#install)`, or by a relative
path to its file, `[Setup](../setup.md)`. A link to a file outside `wiki/`,
`[the config](../src/config.ts)`, names a file git tracks. `wiki check` fails
on a link to a page, heading or file that doesn't exist.

## Sources and verification

A page that describes code lists those files in `sources`, as paths or globs,
and the commit it was last checked against in `verified`. When a source
changes after that commit, `wiki check` fails until the page is reviewed:

:::Steps
1. Read what changed:

   ```sh
   git diff <verified>..HEAD -- <sources>
   ```

2. Update the page where it became wrong.
3. Record the commit you checked:

   ```sh
   wiki verify wiki/<page>.md
   ```
:::

List the few files a page actually describes. Wide globs make every change
stale the page.

## Statuses

Mark where a piece of work stands inline, with the date it got there:
shard the cache :Status[building]{date="2026-11-30"}.

```md
Shard the cache :Status[building]{date="2026-11-30"}
```

A state is one of :Status[idea]{date="2026-01-01"}
:Status[proposed]{date="2026-01-01"} :Status[approved]{date="2026-01-01"}
:Status[building]{date="2026-01-01"} :Status[done]{date="2026-01-01"}
:Status[partial]{date="2026-01-01"} :Status[blocked]{date="2026-01-01"} or
:Status[dropped]{date="2026-01-01"}. `wiki status` lists every marker by state
with its age. People approve plans: propose one, and leave `approved` to them.

## Board threads

Name the thread where a decision was made or work is happening:

```md
Decided in :Thread[the cache discussion]{id="cache-shards"}.
```

When the wiki knows the board's address, the reference links to the thread.

## Components

Directives add structure Markdown can't. A block directive opens with three
colons or more, and a container's colons outnumber the ones it holds, so
`::::Tabs` wraps `:::Tab`. An inline directive takes one colon. `wiki check`
fails on an unknown directive or attribute, and a repo adds its own in
`wiki/wiki.config.ts`.

### Asides

:::Aside
A note sets something beside the text.
:::

:::Aside{type="tip" title="Run it in watch mode"}
`bun run test --watch` reruns what a change touches.
:::

:::Aside{type="caution"}
The migration rewrites every row.
:::

:::Aside{type="danger" icon="lock"}
This deletes the bucket and everything in it.
:::

````md
:::Aside{type="tip" title="Run it in watch mode"}
`bun run test --watch` reruns what a change touches.
:::
````

`type` is `note`, `tip`, `caution` or `danger`; `title` and `icon` replace
the type's own.

### Badges, icons and buttons

Shards are :Badge[new]{variant="success"} in this release, the old cache is
:Badge[deprecated]{variant="caution" size="small"}, and the API is
:Badge[beta]{variant="note" size="large"}.

:LinkButton[Get started]{href="/" icon="right-arrow"}
:LinkButton[Read the plan]{href="/" variant="secondary"}
:LinkButton[Skip]{href="/" variant="minimal"}

```md
Shards are :Badge[new]{variant="success"} in this release.

:LinkButton[Get started]{href="/" icon="right-arrow"}
:LinkButton[Read the plan]{href="/" variant="secondary"}
```

A badge's `variant` is `default`, `note`, `tip`, `success`, `caution` or
`danger`, its `size` `small`, `medium` or `large`. A button's `variant` is
`primary`, `secondary` or `minimal`.

An icon sits in text, :Icon{name="star"}, and takes a `label` when it means
something on its own: :Icon{name="lock" label="Private"}. Its `name` is one
of these, which `Aside`, `Card`, `Tab` and `LinkButton` take as `icon` too:

:Icon{name="information"} `information` :Icon{name="warning"} `warning`
:Icon{name="danger"} `danger` :Icon{name="rocket"} `rocket`
:Icon{name="lightbulb"} `lightbulb` :Icon{name="star"} `star`
:Icon{name="heart"} `heart` :Icon{name="check"} `check`
:Icon{name="close"} `close` :Icon{name="plus"} `plus`
:Icon{name="right-arrow"} `right-arrow` :Icon{name="left-arrow"} `left-arrow`
:Icon{name="chevron-right"} `chevron-right`
:Icon{name="chevron-down"} `chevron-down` :Icon{name="external"} `external`
:Icon{name="open-book"} `open-book` :Icon{name="document"} `document`
:Icon{name="folder"} `folder` :Icon{name="code"} `code`
:Icon{name="terminal"} `terminal` :Icon{name="magnifier"} `magnifier`
:Icon{name="sun"} `sun` :Icon{name="moon"} `moon` :Icon{name="laptop"} `laptop`
:Icon{name="menu"} `menu` :Icon{name="copy"} `copy` :Icon{name="link"} `link`
:Icon{name="pencil"} `pencil` :Icon{name="calendar"} `calendar`
:Icon{name="clock"} `clock` :Icon{name="flag"} `flag` :Icon{name="zap"} `zap`
:Icon{name="target"} `target` :Icon{name="database"} `database`
:Icon{name="server"} `server` :Icon{name="cloud"} `cloud`
:Icon{name="package"} `package` :Icon{name="git-branch"} `git-branch`
:Icon{name="users"} `users` :Icon{name="comment"} `comment`
:Icon{name="lock"} `lock` :Icon{name="key"} `key` :Icon{name="list"} `list`
:Icon{name="map"} `map`

```md
An icon sits in text, :Icon{name="star"}, and takes a label:
:Icon{name="lock" label="Private"}.
```

### Steps

:::Steps
1. Clone the repo.
2. Install:

   ```sh
   bun install
   ```

3. Run the tests.
:::

````md
:::Steps
1. Clone the repo.
2. Install:

   ```sh
   bun install
   ```

3. Run the tests.
:::
````

### Tabs

::::Tabs{syncKey="runtime"}
:::Tab{label="Bun" icon="zap"}
```sh
bun add shoemaker-wiki
```
:::
:::Tab{label="Nix" icon="package"}
```sh
nix develop
```
:::
::::

Labels in one group must differ. Tabs that share a `syncKey` switch together,
and the reader's choice is kept for the next visit:

::::Tabs{syncKey="runtime"}
:::Tab{label="Bun" icon="zap"}
Bun runs the scripts and the tests.
:::
:::Tab{label="Nix" icon="package"}
Nix pins the toolchain.
:::
::::

````md
::::Tabs{syncKey="runtime"}
:::Tab{label="Bun" icon="zap"}
```sh
bun add shoemaker-wiki
```
:::
:::Tab{label="Nix" icon="package"}
```sh
nix develop
```
:::
::::
````

### Details

:::Details{summary="Why not Redis?"}
It costs money while idle, and the cache fits on disk.
:::

```md
:::Details{summary="Why not Redis?"}
It costs money while idle, and the cache fits on disk.
:::
```

### Cards

::::Cards
:::Card{title="Fast" icon="zap"}
Answers come from memory.
:::
:::Card{title="Cheap" icon="cloud"}
Nothing runs while the project sits idle.
:::
::LinkCard{title="Home" href="/" description="Where to start reading"}
::LinkCard{title="llms.txt" href="/llms.txt" description="Every page, for an agent"}
::::

```md
::::Cards
:::Card{title="Fast" icon="zap"}
Answers come from memory.
:::
::LinkCard{title="Home" href="/" description="Where to start reading"}
::::
```

`::::Cards{stagger="true"}` offsets every second card.

### File trees

:::FileTree
- src/
  - **cache.ts** the part this page is about
  - config.ts
  - …
- test/
  - cache.test.ts
- package.json
- README.md
:::

```md
:::FileTree
- src/
  - **cache.ts** the part this page is about
  - config.ts
  - …
- package.json
:::
```

A trailing `/` makes a folder, as does a nested list. Bold highlights an
entry, text after the name is a comment, and `…` or `...` stands for what is
left out.

### Code blocks

A fence takes options after its language. `title` names the file:

```ts title="src/cache.ts" {2} "shards"
export const cacheOf = (run: Run) => ({
  shards: shardsOf(run),
  key: hash(run.config),
});
```

A shell fence is framed as a terminal:

```sh
bun run wiki:check
```

`ins` and `del` mark lines as added and removed, and a `diff` fence with
`lang` does it from its `+` and `-` column:

```diff lang="ts"
 const key = hash(config);
-const shards = 4;
+const shards = shardsOf(run);
```

````md
```ts title="src/cache.ts" {2} "shards"
```diff lang="ts"
````

`{2}` or `{1,4-6}` marks lines, `ins={…}` and `del={…}` mark them added or
removed, and `"text"` marks every match. `wiki check` fails on any other
option.

### Diagrams

A `mermaid` fence is drawn when the site is built, in the theme's colors:

```mermaid
graph LR
  Page[wiki/*.md] --> Check[wiki check]
  Page --> Build[wiki build]
  Build --> Site[static site]
```

````md
```mermaid
graph LR
  Page[wiki/*.md] --> Check[wiki check]
  Page --> Build[wiki build]
```
````

A diagram is a flowchart (`flowchart` or `graph`), `sequenceDiagram`,
`stateDiagram-v2`, `classDiagram`, `erDiagram` or `xychart-beta`.
`wiki check` fails on one that doesn't render.

## Writing about the project

Write about the project, not about how the page was written. `wiki check`
fails on names of assistants, on who asked for what, and on review rounds,
outside code. A repo can ban more phrases in `wiki/wiki.config.ts`.
