# shoemaker-wiki

A project wiki kept as Markdown pages in the repo's `wiki/` folder. People
and agents improve the pages over time, `wiki check` checks them, and the
pages render as an Effect UI site. The pages hold what stays true for months:
what the project is, where it stands, its plans and what was learned.
Short-lived coordination belongs on [`shoemaker-board`](../board).

```sh
bun add -d shoemaker-wiki effect @effect/platform-bun
```

| Import | Holds |
|---|---|
| `wiki` (bin) | `check`, `catalog`, `verify`, `status`, `dev` and `build` |
| `shoemaker-wiki` | `defineWiki` and `directive` for `wiki/wiki.config.ts`, and the checks as functions |
| `/alchemy` | `Wiki` for the host's stack, and `WikiAllowedEmails`, the secret a private wiki reads |

## Pages

A page's address is its path under `wiki/` without `.md`. A folder's
`index.md` is the folder's address: `wiki/index.md` is `/`,
`wiki/plans/caching.md` is `/plans/caching/`. Each page opens with
frontmatter:

```md
---
title: Caching
description: One line that says when to read the page.
order: 2
sources: src/cache/**, src/config.ts
verified: 1a2b3c4
---
```

`title` and `description` are required. `order` sorts a page in its sidebar
group, and a folder's `index.md` `order` sorts the group; `label` replaces
the title in the sidebar. `sources` and `verified` tie the page to the code
it describes.

The site serves the full guide to writing pages at `/wiki/guide/`, a
gallery that shows each component rendered above its source:

- Block directives: `Aside` (`note`, `tip`, `caution`, `danger`), `Steps`,
  `Tabs` and `Tab` (tabs sharing a `syncKey` switch together and the
  reader's choice is kept), `Details`, `Cards`, `Card`, `LinkCard` and
  `FileTree` (a bulleted list: bold highlights an entry, text after a name is
  a comment, `…` stands for what is left out).
- Inline directives: `:Badge[beta]{variant="caution"}`,
  `:Icon{name="star"}`, `:LinkButton[Get started]{href="/setup/"}`, status
  markers (`:Status[building]{date="2026-11-30"}`) and board thread
  references (`:Thread[the cache talk]{id="cache-shards"}`). `Aside`, `Card`,
  `Tab` and `LinkButton` take an `icon` from the same set.
- Code fences take options after the language: `title="src/cache.ts"`,
  `{1,4-6}` to mark lines, `ins={…}` and `del={…}`, `"text"` to mark every
  match, and `lang="ts"` on a `diff` fence. A shell fence is framed as a
  terminal, and every block has a copy button.
- A `mermaid` fence is drawn as SVG at build time (flowchart, sequence,
  state, class, ER and XY charts), in the theme's colors.

The guide ships in the package, so a version bump updates it.

## Commands

Run them where `wiki/` is, or pass `--cwd`:

```sh
wiki check
wiki catalog
wiki status
wiki verify wiki/setup.md
wiki build
wiki dev
```

- `check` fails, with `file:line` for each problem, on bad frontmatter, an
  unknown directive or attribute, a link to a page, heading or file that
  doesn't exist, an unknown status or a date not on the calendar, a thread id
  longer than the board allows, text about how the page was written instead
  of the project (assistant names, "the user", review rounds), a code fence
  option it doesn't know, a diagram that doesn't render, a `FileTree` that
  isn't one bulleted list, two tabs in one group with the same label, an
  accent that isn't a hex color, a source
  changed since the page's `verified` commit, and a catalog that differs from
  the pages. It reads only the repo and git, never the network.
- `catalog` writes `wiki/llms.txt`: the home page, then one line per page
  with its address, title and description, grouped as the sidebar. Agents
  read it first and open only the pages they need. Commit it.
- `status` lists every status marker by state, with its page, heading, date
  and age. It never fails: age is reported, not enforced.
- `verify <page>` sets the page's `verified` to the current commit. Run it
  after reading what changed in its sources
  (`git diff <verified>..HEAD -- <sources>`) and updating the page.
- `build` prerenders every page, a 404 page, `/llms.txt` and the search index
  to `dist/wiki` (`--out` moves it). Every page reads without scripts.
- `dev` serves the same site on port 4321 (`--port`) and reloads on a page
  edit.

`sources` checking needs the commits back to each page's `verified`: in CI,
check out with `fetch-depth: 0`.

With `BOARD_APP_URL` set, `build` and `dev` link each thread reference to
`<BOARD_APP_URL>/?thread=<id>`. Without it a reference renders as its label
and id.

## The repo's own directives

`wiki/wiki.config.ts` adds directives, as a Schema of their attributes and a
view, and phrases `check` bans:

```ts
// wiki/wiki.config.ts
import { Schema } from 'effect';
import { defineWiki, directive } from 'shoemaker-wiki';

export default defineWiki({
  directives: {
    Chart: directive(Schema.Struct({ run: Schema.String }), (h, { run }) =>
      h.figure.attr('data-run', run).children(h.figcaption(`Run ${run}`)),
    ),
  },
  bannedPhrases: [/\bper our chat\b/iu],
});
```

A page then writes `::Chart{run="main-1v1"}`. An attribute the Schema
rejects fails `check`, and so does a name a standard directive already has.

## The site

The site is styled with Tailwind CSS and its typography plugin: a header
with search (Ctrl+K or ⌘K) and the theme (auto, light or dark), a sidebar of
collapsible groups, the page's contents with the heading being read
highlighted, previous and next in sidebar order, and each page's last commit
date. On a phone the sidebar opens from a menu button and the contents fold
under the title. `theme.accent` in `wiki/wiki.config.ts` sets the accent
color, links, buttons and highlights included:

```ts
export default defineWiki({ theme: { accent: '#7c3aed' } });
```

A host's directive views can use Tailwind classes too.

## Hosting

Locally, `wiki dev` and `wiki build` are all there is. That costs nothing and
needs no account, and suits a public repo, whose `wiki/` is public on GitHub
anyway.

On Cloudflare, `Wiki` deploys the built site as a Worker serving static files
from the host's Alchemy stack. It runs `wiki build` at deploy, so the host
builds nothing first. An idle wiki costs nothing.

```ts
// alchemy.run.ts
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import { Effect } from 'effect';
import { Wiki } from 'shoemaker-wiki/alchemy';

export default Alchemy.Stack(
  'my-app',
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* () {
    const wiki = yield* Wiki({
      root: import.meta.dirname,
      // Optional: prod serves wiki.example.com, stage dev dev.wiki.example.com.
      domain: 'wiki.example.com',
    });

    return { wiki: wiki.url };
  }),
);
```

- `visibility` is `private` by default: the site sits behind a Cloudflare
  Access application, and only the emails in `WIKI_ALLOWED_EMAILS`
  (comma-separated) get any page, `/llms.txt` or asset. Keep that secret in
  the repo's secrets manager, never in a tracked file; add the
  `shoemaker-wiki/alchemy` module to the stack's `Secret.all([...])` so
  `secrets:check` and `secrets:set` see it. A deploy without it fails,
  naming it, before it declares anything. `visibility: 'public'` serves
  anyone.
- **Visibility hides the site, not the pages.** In a public repo, `wiki/` is
  public on GitHub whatever `visibility` says.
- `boardAppUrl`: pass `Board`'s `appUrl` when the stack deploys the board,
  and thread references link into its app.
- Alchemy keys the site's state by its logical id, `Wiki`. Never rename it.

### Private wikis: one-time Zero Trust setup

Cloudflare Access needs a Zero Trust organization on the account, created
once by hand:

1. In the Cloudflare dashboard, open **Zero Trust** and pick a team name. It
   becomes the login page, `<team>.cloudflareaccess.com`.
2. Choose the **Free** plan (up to 50 users).
3. Keep the default **One-time PIN** login method, or add an identity
   provider.
4. Give the API token the stack deploys with **Access: Apps and Policies:
   Edit**.

Each deploy then creates and updates the wiki's Access application and its
allow policy itself.
