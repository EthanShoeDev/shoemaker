---
'shoemaker': patch
'shoemaker-oxlint-config': patch
---

Effect 4.2.0, with Alchemy and Effect UI from npm:

- Every Effect package moves to 4.2.0.
- Effect UI ships inside `effect` (`effect/ui`, `effect/ui/html`,
  `effect/ui/kit`), so new apps depend on no `@effect/ui` snapshot.
  `@effect/ui-native` and `@effect/ui-devtools` come from npm at `effect`'s
  version, and the root overrides hold them there with the rest of the Effect
  family. The generated AGENTS.md points agents at the Effect UI guide in each
  app's `node_modules/effect/AGENTS.md`.
- Alchemy comes from npm: every `alchemy` and `@alchemy.run/*` package at
  `2.0.0-beta.88`, and the `@distilled.cloud/*` SDKs at `1.0.0-rc.23`. No
  more pkg.alchemy.run preview builds that disappear a week after `main`
  moves. Packages a repo added itself (`@alchemy.run/sql`) are held to the
  same release.
- Foldkit has no release for Effect 4.2 yet (it peers on `~4.1.0`). The
  overrides run it on 4.2, and the generated Foldkit sample builds and tests
  clean on it.

Sync rewrites the manifests, configs, catalog and overrides. Effect UI
starter files are yours, so their imports move by hand. In a repo with an
Effect UI app:

1. Run `bunx shoemaker@latest sync`, then `bun install`.
2. In every Effect UI app, move imports from the `@effect/ui` snapshot to
   `effect`, leaving `@effect/ui-native` and `@effect/ui-devtools` as they
   are:
   - `'@effect/ui'` → `'effect/ui'`
   - `'@effect/ui/<path>'` → `'effect/ui/<path>'` (for example
     `'@effect/ui/html/HtmlServerHttp'` → `'effect/ui/html/HtmlServerHttp'`)
   - `'@effect/ui-kit'` → `'effect/ui/kit'`
   - `'virtual:@effect/ui/document'` → `'virtual:effect/ui/document'`
   - `/// <reference types="@effect/ui/html/HtmlServerViteDocument" />` →
     `/// <reference types="effect/ui/html/HtmlServerViteDocument" />`

   To find them: `grep -rnE "@effect/ui(['\"/]|-kit)" apps packages --include='*.ts' --include='*.tsx'`.
3. Delete `@effect/ui` and `@effect/ui-kit` from each Effect UI app's
   `package.json`, the root `package.json` catalog and its `overrides`. Sync
   merges into those files and never removes a key, so they stay until you
   do. Then run `bun install` again.
4. Run `bun run typecheck` and fix what Effect 4.2 changed in your own code.
   Ones this repo hit: `Yaml.parse` returns a `Result`, as `Json5.parse` and
   `Toml.parse` already did, rather than throwing; `FileSystem.glob` takes a `PathFilter`
   (`PathFilter.select([pattern, PathFilter.exclude('**/dist')], { dot: true })`)
   instead of `dot`/`exclude` options; every `SqlClient` now has `batch`.
5. Run `bun run effect-versions:check`. If a package still resolves an
   older `@effect/*` (Foldkit pulls `@effect/platform-browser` and
   `@effect/platform-node` at 4.1), add it to the root `overrides` at
   `effect`'s version, as the check says, and run `bun install`.
