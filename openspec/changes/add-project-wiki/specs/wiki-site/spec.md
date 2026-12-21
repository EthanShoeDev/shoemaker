# Spec Delta

## Purpose

Renders a repo's wiki as a site people browse, and lets the repo choose whether it stays on the developer's machine or is deployed, and whether a deployed one is private or public.

## ADDED Requirements

### Requirement: A repo turns the wiki on in its config
`shoemaker.config.ts` SHALL accept an optional `wiki` key. With it, sync SHALL add `shoemaker-wiki` as a root dev dependency, the `wiki:*` root scripts, and seed pages in `wiki/` that it writes once and never rewrites. Without it, sync SHALL write none of them.

#### Scenario: Turn the wiki on
- **WHEN** a config gains `wiki: { hosting: 'local' }` and sync runs
- **THEN** the repo has `wiki/index.md`, `wiki/llms.txt`, the `wiki:dev`, `wiki:build` and `wiki:check` scripts, and `shoemaker-wiki` in its root dev dependencies

#### Scenario: Edited seed pages survive sync
- **WHEN** a repo edits `wiki/index.md` and sync runs again
- **THEN** the page keeps its edits

### Requirement: Pages render as a static site
`wiki:build` SHALL prerender every page to HTML, with a sidebar of groups and pages, a table of contents per page, and highlighted code blocks. A page's text SHALL be readable with scripts disabled. `wiki:dev` SHALL serve the same site and reload when a page changes.

#### Scenario: Read without scripts
- **WHEN** a built page is opened with JavaScript disabled
- **THEN** its title, text, tables and code blocks are shown

#### Scenario: Live edit
- **WHEN** a page is saved while `wiki:dev` runs
- **THEN** the open browser shows the new text without a manual reload

### Requirement: The site can be searched without a server
The built site SHALL search page titles, headings and text in the browser, from an index made at build time, with no server call.

#### Scenario: Search a heading
- **WHEN** a reader searches a word that appears only in one page's heading
- **THEN** that page and heading are the first result

### Requirement: The site serves the catalog
The site SHALL serve the catalog at `/llms.txt`, as generated in `wiki/llms.txt`.

#### Scenario: Agent reads the hosted catalog
- **WHEN** an agent fetches `/llms.txt` from the site
- **THEN** it gets the same text as the repo's `wiki/llms.txt`

### Requirement: Local hosting deploys nothing
With `hosting: 'local'`, the wiki SHALL be served only by `wiki:dev` and built only by `wiki:build`. The repo's infra stack SHALL declare no resource for it.

#### Scenario: Local wiki in a deployed repo
- **WHEN** a repo deploys to Cloudflare and sets `wiki: { hosting: 'local' }`
- **THEN** its infra stack declares no wiki resource

### Requirement: Cloudflare hosting deploys the wiki with the repo's stack
With `hosting: 'cloudflare'`, the repo's infra stack SHALL deploy the built site to Cloudflare and output its URL. The option SHALL be rejected unless the repo deploys to Cloudflare with Alchemy.

#### Scenario: Hosted wiki
- **WHEN** a repo that deploys to Cloudflare sets `wiki: { hosting: 'cloudflare' }`
- **THEN** its infra stack declares the wiki and outputs its URL

#### Scenario: No Cloudflare deploy
- **WHEN** a repo with `infra.deploy` other than Cloudflare sets `wiki: { hosting: 'cloudflare' }`
- **THEN** config validation fails, naming `wiki.hosting`

### Requirement: A hosted wiki is private unless made public
A hosted wiki's `visibility` SHALL be `private` or `public`, `private` when absent. A private wiki SHALL refuse every request without a Cloudflare Access identity on its allow list. A public wiki SHALL serve anyone. `visibility` SHALL be rejected with `hosting: 'local'`.

#### Scenario: Default is private
- **WHEN** a config sets `wiki: { hosting: 'cloudflare' }` without `visibility`
- **THEN** the deployed wiki is behind Cloudflare Access

#### Scenario: Visitor not on the allow list
- **WHEN** someone not on a private wiki's allow list requests any page, `/llms.txt` or an asset
- **THEN** they get no wiki content

#### Scenario: Public wiki
- **WHEN** a config sets `visibility: 'public'`
- **THEN** any visitor can read every page

#### Scenario: Visibility on a local wiki
- **WHEN** a config sets `wiki: { hosting: 'local', visibility: 'public' }`
- **THEN** config validation fails, naming `wiki.visibility`

### Requirement: A private wiki's allow list stays out of the repo
The emails a private wiki allows SHALL come from the repo's secrets manager at deploy, not from the config or any tracked file. A deploy without them SHALL fail before creating any resource.

#### Scenario: Allow list missing
- **WHEN** a private wiki is deployed and its allow-list secret is unset
- **THEN** the deploy fails naming the secret, and no wiki resource is created

### Requirement: A hosted wiki can have its own domain
A hosted wiki MAY set `domain`. Stage `prod` SHALL bind the domain and every other stage `<stage>.<domain>`. `domain` SHALL be rejected with `hosting: 'local'`.

#### Scenario: Staged domain
- **WHEN** a hosted wiki sets `domain: 'wiki.example.com'` and stage `dev` deploys
- **THEN** that stage's wiki is served at `dev.wiki.example.com`
