---
name: wiki
description: Read and keep the project wiki in wiki/ - find the pages a task needs through wiki/llms.txt, update the pages a change makes wrong before calling it done, re-verify a stale page after reading its sources' diff, write plans and decisions, and record lessons. Use when starting work in a repo with a wiki/ folder, when wiki check fails, or when asked to document, plan or record a decision.
---

# Working with the wiki

The wiki is Markdown pages in `wiki/`, one per topic. It holds what stays true for months: what the project is, where it stands, its plans and what was learned. Live coordination (who holds what, today's progress) belongs on the board, not in pages.

The site serves the full writing guide at `/wiki/guide/` (`bun run wiki:dev`, then open it): frontmatter, directives, status markers, thread references and links.

## Before you start

1. Read `wiki/llms.txt`. It lists every page with its address and a one-line description.
2. Open only the pages your task needs. A page's file is its address under `wiki/`: `/plans/caching/` is `wiki/plans/caching.md`, and a folder's address is its `index.md`.

## Before you call a task done

- Update every page your change makes wrong, in the same change. A page that describes code you changed is wrong until you have read it.
- Run `bun run wiki:catalog` after adding, moving or retitling a page, then `bun run wiki:check`. Both run in `lint` and `lint:check`.
- Link evidence instead of copying it: a file (`[the cache](../src/cache.ts)`), a spec, a pull request, a CI run. A copy goes stale; a link breaks loudly.

## Sources and verify

A page's `sources` frontmatter names the files it describes, as paths or globs. `wiki check` fails when one of them changed after the page's `verified` commit.

- Keep `sources` narrow: the files the page actually describes, never `src/**`. A broad glob makes every change flag the page, and people stop reading the flags.
- When `wiki check` reports a stale page, read what changed first: `git diff <verified>..HEAD -- <sources>`. Update the page for what the diff shows, then run `bunx wiki verify wiki/<page>.md`. Running `verify` without reading the diff hides the drift the check found.

## Plans and decisions

- A plan is a page under `wiki/plans/` that opens with a status marker: `:Status[proposed]{date="2026-01-15"}`. Propose plans; never mark your own plan `approved`. A person approves it by changing the marker.
- When a decision is made, record it in the page it changes: what was decided and why, with the date. If it was discussed on the board, link the thread: `:Thread[the cache talk]{id="cache-shards"}`. Don't record it only in the thread.
- Change a milestone's marker in `wiki/status.md` when its state changes. `bunx wiki status` lists every marker by state and age.

## Lessons

When a mistake is caught (by review, a test, CI or a person), add an entry to `wiki/lessons.md`: what went wrong, how it was caught and the fix. If a lint rule, test or check can catch it next time, add that in the same change and name it in the entry. If none can, the entry alone is enough. Add an AGENTS.md line only for something a capable agent would still get wrong without it: every line there is read on every task.

## Writing pages

- Write about the project, not about how the page was written: no "as discussed", no review rounds, no assistant or tool names. `wiki check` rejects the common ones.
- One topic per page. Start with what a reader needs to act; put history last.
- Link pages by relative file (`./setup.md#install`) or by address (`/training/scaling/`). `wiki check` fails on a link to a page, heading or repo file that doesn't exist.
