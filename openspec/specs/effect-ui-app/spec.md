# effect-ui-app Specification

## Purpose

Defines what shoemaker generates for an Effect UI (`effect/ui`) web app: its config options, rendering modes, starter code and tests, deploys, and how a repo still on the retired `foldkit` kind is told to move to it.

## Requirements

### Requirement: Effect UI is a web app kind
`shoemaker.config.ts` SHALL accept apps of kind `effect-ui`. `rendering` (`ssr` or `spa`, default `ssr`) and `domain` SHALL be accepted on `effect-ui` apps only. Config validation SHALL reject them on any other kind.

#### Scenario: An Effect UI app with options
- **WHEN** a config lists `{ name: 'site', kind: 'effect-ui', rendering: 'spa', domain: 'example.com' }`
- **THEN** the config decodes and sync generates `apps/site`

#### Scenario: Options on the wrong kind
- **WHEN** a config sets `rendering` on an `effect-api` app
- **THEN** sync fails, and the message says that only an `effect-ui` app chooses how it renders

### Requirement: Server rendering by default
An `effect-ui` app without `rendering: 'spa'` SHALL render pages through its server entry in development. Its build SHALL write an HTML file for every path the server entry lists for prerendering, plus a 404 page, and SHALL emit a web handler that renders any other path. The app SHALL import that handler under one name (`#server`) that typechecks before any build and loads the built handler after one.

#### Scenario: Prerendered at build
- **WHEN** a freshly generated `ssr` app runs `bun run build`
- **THEN** the client output holds `index.html` for `/`, `about.html` for `/about` and `404.html`, each with the page's markup already in it

#### Scenario: A path nobody listed
- **WHEN** the built web handler receives a request for a path not listed for prerendering
- **THEN** it answers with the rendered page for a known route, or a 404 with the not-found page for an unknown one

#### Scenario: Typecheck before a build
- **WHEN** a freshly generated `ssr` app is typechecked before `bun run build` has run
- **THEN** the typecheck passes, including the files that import the handler

#### Scenario: The handler's own test
- **WHEN** the generated `ssr` app's tests run through the task runner
- **THEN** its build runs first, and a test of the built handler passes

### Requirement: Client-only rendering
An `effect-ui` app with `rendering: 'spa'` SHALL render only in the browser, from `index.html`, and its build SHALL emit no server entry or web handler.

#### Scenario: SPA build
- **WHEN** a generated `spa` app runs `bun run build`
- **THEN** the output is static files only, and `index.html` holds an empty app container

### Requirement: The domain is the prerender origin
When an `ssr` app sets `domain`, prerendering SHALL request each page on `https://<domain>`, so URLs the pages build from the request use the real site's origin.

#### Scenario: Canonical URL at build
- **WHEN** an `ssr` app with `domain: 'example.com'` prerenders `/about`
- **THEN** the page sees its request URL as `https://example.com/about`

### Requirement: A web starter that passes every check
A new `effect-ui` app SHALL start as a counter with two routes (`ssr`) or a counter (`spa`), with at least one Story test of `update` and one Scene test of the view. In a freshly generated repo, the app's typecheck, lint, tests and build SHALL pass with no edits.

#### Scenario: Fresh repo
- **WHEN** a repo with one `ssr` and one `spa` `effect-ui` app is generated, installed and checked
- **THEN** every check the repo defines passes, and `shoemaker sync --check` reports no drift

### Requirement: Sync keeps the web app's own code
Sync SHALL rewrite the files shoemaker owns for an `effect-ui` app (build config, test config, package manifest and tsconfig) and SHALL never rewrite its starter sources, HTML template, stylesheet or README after the first write.

#### Scenario: Edited starter survives sync
- **WHEN** a developer rewrites `src/App.ts` and runs `shoemaker sync`
- **THEN** `src/App.ts` keeps the developer's content

### Requirement: Cloudflare deploys render like the build
When the repo deploys to Cloudflare, the infra stack SHALL deploy each `effect-ui` app as a Worker with its client assets. Files in the build SHALL be served as-is. For any other path, an `ssr` app SHALL answer with its web handler, and an `spa` app with its app shell.

#### Scenario: Deep link into an SPA
- **WHEN** a browser loads `/settings` directly from a deployed `spa` app
- **THEN** it receives the app shell, and the app renders the route

#### Scenario: Unlisted page on an SSR deploy
- **WHEN** a browser requests an unlisted path from a deployed `ssr` app
- **THEN** the Worker answers with the server-rendered page

### Requirement: Cloudflare binds the app's domain per stage
When an `effect-ui` app sets `domain` and the repo deploys to Cloudflare, stage `prod` SHALL bind the domain itself, and every other stage SHALL bind `<stage>.<domain>`.

#### Scenario: Preview stage
- **WHEN** stage `pr-42` deploys an app with `domain: 'example.com'`
- **THEN** the app is bound to `pr-42.example.com`, and `example.com` stays with `prod`

### Requirement: AWS deploys are static
When the repo deploys to AWS, the infra stack SHALL deploy each `effect-ui` app's client build as a static site. An `ssr` app's unlisted paths SHALL NOT be server-rendered there. The generated stack SHALL say so where the site is declared.

#### Scenario: AWS SSR app
- **WHEN** a repo deploying to AWS has an `ssr` `effect-ui` app
- **THEN** the stack deploys its prerendered pages and assets as a static site, with a comment that on-demand rendering is not wired on AWS

### Requirement: Foldkit is retired
shoemaker SHALL NOT generate Foldkit apps. `shoemaker init` SHALL NOT offer a Foldkit kind, and `shoemaker adopt` SHALL leave an app that depends on `foldkit` out of the config it writes. A config with an app of kind `foldkit` SHALL fail to load, before any other validation, with an error that names the app, says the kind was removed, and points to `effect-ui` and the migration steps in the changelog.

#### Scenario: Picking a web framework
- **WHEN** a developer runs `shoemaker init` and reaches the app kinds
- **THEN** Effect UI is the only web app kind besides TanStack Start, and no Foldkit kind is listed

#### Scenario: A repo still on Foldkit
- **WHEN** `shoemaker sync` or `shoemaker doctor` loads a config with `{ name: 'site', kind: 'foldkit' }`
- **THEN** it fails with `RetiredAppKind` naming `apps.site.kind`, `'effect-ui'` and the migration steps, and writes nothing

### Requirement: Effect UI web apps share the theme
An `effect-ui` app SHALL count as a UI app for the shared `theme` package. When a repo has more than one UI app, its stylesheet SHALL import the shared web tokens, as a TanStack Start app's does.

#### Scenario: Effect UI beside TanStack Start
- **WHEN** a repo has an `effect-ui` app and a `tanstack-start` app
- **THEN** sync generates the `theme` package, and the Effect UI stylesheet imports its web tokens

### Requirement: Adopt recognizes Effect UI web apps
`shoemaker adopt` SHALL infer kind `effect-ui` for an app that depends on `@effect/ui-devtools` (or, before Effect 4.2, `@effect/ui`) and not on `@effect/ui-native`. It SHALL infer `rendering: 'spa'` when that app has no `src/entry.server.ts`.

#### Scenario: Adopting a client-only app
- **WHEN** `adopt` reads an app that depends on `@effect/ui-devtools` and has no `src/entry.server.ts`
- **THEN** the inferred config lists it as `kind: 'effect-ui'` with `rendering: 'spa'`

### Requirement: Doctor catches a broken server-rendered app
`shoemaker doctor` SHALL fail, with a fix, for an `effect-ui` app whose build config server-renders while `src/entry.server.ts` is missing. It SHALL pass when every server-rendered `effect-ui` app has one.

#### Scenario: Missing server entry
- **WHEN** an `effect-ui` app's build config names a server entry and `src/entry.server.ts` does not exist
- **THEN** doctor reports it, and the fix offers either `rendering: 'spa'` in the config or adding the server entry
