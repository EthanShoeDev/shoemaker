---
title: Writing the wiki
description: How pages are written, linked, sourced and marked with a status, and what wiki check enforces.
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

| File                    | Address           |
| ----------------------- | ----------------- |
| `wiki/index.md`         | `/`               |
| `wiki/setup.md`         | `/setup/`         |
| `wiki/plans/index.md`   | `/plans/`         |
| `wiki/plans/caching.md` | `/plans/caching/` |

Every page opens with frontmatter:

```md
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

1. Read what changed: `git diff <verified>..HEAD -- <sources>`.
2. Update the page where it became wrong.
3. Run `wiki verify wiki/<page>.md` to record the commit you checked.

List the few files a page actually describes. Wide globs make every change
stale the page.

## Statuses

Mark where a piece of work stands inline, with the date it got there:

```md
Shard the cache :Status[building]{date="2026-11-30"}
```

A state is one of `idea`, `proposed`, `approved`, `building`, `done`,
`partial`, `blocked` or `dropped`. `wiki status` lists every marker by state
with its age. People approve plans: propose one, and leave `approved` to them.

## Board threads

Name the thread where a decision was made or work is happening:

```md
Decided in :Thread[the cache discussion]{id="cache-shards"}.
```

When the wiki knows the board's address, the reference links to the thread.

## Directives

Directives add structure the Markdown can't. A container's colons must
outnumber the ones it holds, so `::::Tabs` wraps `:::Tab`.

```md
:::Aside{type="caution" title="Before you deploy"}
Run the migration first.
:::

:::Steps
1. Install.
2. Configure.
:::

::::Tabs
:::Tab{label="Bun"}
`bun add x`
:::
:::Tab{label="Docker"}
`docker run x`
:::
::::

:::Details{summary="Why not Redis?"}
It costs money while idle.
:::

::::Cards
:::Card{title="Fast"}
Answers from memory.
:::
::LinkCard{title="Setup" href="/setup/" description="Install and configure"}
::::

:::FileTree
- src/
  - cache.ts
:::
```

An `Aside` `type` is `note`, `tip`, `caution` or `danger`. A repo can add its
own directives in `wiki/wiki.config.ts`.

## Writing about the project

Write about the project, not about how the page was written. `wiki check`
fails on names of assistants, on who asked for what, and on review rounds,
outside code. A repo can ban more phrases in `wiki/wiki.config.ts`.
