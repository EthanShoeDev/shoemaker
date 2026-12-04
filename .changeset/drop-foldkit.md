---
'shoemaker': patch
---

Drop the `foldkit` app kind. Effect UI (`effect-ui`) replaces it: it ships in
`effect`, takes the same `rendering` and `domain` options, and deploys the
same way. The wizard no longer offers Foldkit, `adopt` leaves a Foldkit app
out of the config it writes, and the Foldkit pins, generator and
`foldkit-rendering` doctor check are gone. A config that still has
`kind: 'foldkit'` stops `sync` and `doctor` with `RetiredAppKind`, naming
the app.

Sync can't port an app's code, so a repo with a Foldkit app moves by hand.
For each Foldkit app (`apps/<name>`):

1. Read the Effect UI guide that ships with `effect`
   (`node_modules/effect/AGENTS.md`, "Building user interfaces with
   `effect/ui`", and the topic guides it links) before changing code.
2. In `shoemaker.config.ts`, change the app's `kind` from `'foldkit'` to
   `'effect-ui'`. Keep its `rendering` and `domain`.
3. Run `bunx shoemaker@latest sync`. It rewrites the app's owned files
   (`vite.config.ts`, `vitest.config.ts`, `tsconfig.json`) for Effect UI and
   swaps its starter files: untouched Foldkit starters are replaced or
   removed, and edited ones are reported as conflicts. Leave the conflicts
   for now; sync keeps reporting them until step 6.
4. Port the app's code to Effect UI, using the new starter files (`App.ts`,
   `routes.ts`, `entry.client.ts` and `entry.server.ts`, or `Counter.ts` and
   `main.ts` for a SPA) as the pattern:
   - `defineMessageUnion` becomes `UiSchema.TaggedEnum`, and the Model a
     `Schema.Struct` given to `Html.component({ name, props, model,
     message })`.
   - `update` becomes `.make({ init, update, view, subscriptions, head })`,
     with one handler per message tag that returns `$.evolve({ … })`, adds
     Commands with `.run(…)`, or returns `$.model` unchanged.
   - `Command.define` becomes `Command.Service` (for a body that needs a
     service, implemented with `toLayer` and provided with
     `Component.provide`) or `Command.make`. A Command that can fail is
     issued through `Command.match`.
   - `Subscription.make` becomes the component's `subscriptions`, returning
     a list in which `false` turns one off.
   - The view's `h.div([h.Class('…'), h.OnClick(m)], [children])` becomes
     `h.div.class('…').on('click', m).children(…)`; keyed rows use
     `.key(id)`; the document title moves to `head` (`Head.title(…)`).
   - `Runtime.run` and `Runtime.makeApplication` become
     `BrowserHost.mount(Component, props, element)` (SPA) or
     `HtmlHydrate.hydrate` with `src/entry.server.ts` (server-rendered), as
     the starter entries do. Flags become the root component's props.
   - `@alchemy.run/domain/Foldkit` becomes `@alchemy.run/domain/EffectUI`:
     `DomainEffectUI.make(Api)` gives each Api command a `Command.Service`
     and each View `watch`/`events` Subscriptions; provide its `layer`
     where the app mounts.
   - `foldkit/story` tests become `Story` (from `effect/ui/testing`) and
     `HtmlScene` (from `effect/ui/html/testing`) tests: `Story.make`, then
     `send`, `resolve` or `fail`, and read `s.model`.
5. Remove Foldkit from the app's `package.json` (`foldkit`,
   `@foldkit/vite-plugin`, `@foldkit/devtools`, `happy-dom` if only the
   Foldkit tests used it, and `@effect/platform-browser` if nothing imports
   it), and from the root `package.json` catalog and `overrides`. Sync
   merges into these files and never removes a key. Then run `bun install`.
6. Resolve the conflicts from step 3: keep your ported files, then run
   `bunx shoemaker@latest sync --force 'apps/<name>/**'` only for starters
   you want replaced by the Effect UI ones. Run sync again until it reports
   no conflicts for the app.
7. `alchemy.run.ts` is a starter file, so sync doesn't change its site. Swap
   `Cloudflare.Website.Foldkit('<Id>', { rootDir, domain })` for what a new
   Effect UI app gets. Server-rendered:

   ```ts
   const site = yield* Cloudflare.Website.StaticSite('<Id>', {
     cwd: path.resolve(import.meta.dirname, 'apps/<name>'),
     command: 'bun run build',
     outdir: 'dist/client',
     main: path.resolve(import.meta.dirname, 'apps/<name>/src/worker.ts'),
     domain: host('<domain>'), // only if the app has one
   });
   ```

   A SPA uses `outdir: 'dist'` and
   `assets: { notFoundHandling: 'single-page-application' }` instead of
   `main`. On AWS, `AWS.Website.Foldkit` becomes `AWS.Website.StaticSite`
   with `path`, `build: { command: 'bun run build', output: 'dist/client' }`
   and `errorPage: '404.html'` (a SPA: `output: 'dist'` and `spa: true`).
   If no site needs `@alchemy.run/frontend-frameworks` any more (no
   TanStack Start app), remove it from the root `package.json`.
8. Run `bun run typecheck`, `bun run test` and `shoemaker doctor` until they
   pass, then `bun run build` in the app.
