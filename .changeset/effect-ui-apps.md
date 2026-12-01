---
'shoemaker': patch
'shoemaker-oxlint-config': patch
---

Two new app kinds on [Effect UI](https://github.com/Effect-TS/ui), the Effect
team's frontend framework:

- `effect-ui`: a web app on `@effect/ui/html`. It takes `rendering` and
  `domain` as a Foldkit app does. With `ssr` (the default), `vite build`
  prerenders the server entry's paths and emits a web handler. On Cloudflare a
  Worker serves that handler behind the built files, and on AWS the site is
  static.
- `effect-ui-native`: an iOS and Android app on `@effect/ui-native`, an Expo
  dev-client project that renders with no React. It gets everything an `expo`
  app does, `androidRelease` included.

Effect UI isn't on npm. Every `@effect/ui*` package is a pkg.pr.new snapshot
of one commit, and the root `package.json` overrides `@effect/ui` (and
`@effect/ui-kit`, devtools' peer) to it. The wizard now lists Effect UI before
Foldkit, which it calls legacy. `adopt` and `doctor` know both kinds, and
`shoemaker-oxlint-config` gains an `effectUi` flag.

Existing repos change only when they add one of these apps. One exception: a
repo with two apps that ship Android releases now keeps their identical
`android-release.ts` helpers out of jscpd.
