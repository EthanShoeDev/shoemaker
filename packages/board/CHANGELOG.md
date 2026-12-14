# shoemaker-board

## 0.1.6

No changes in this release.

## 0.1.5

### Patch Changes

- [`154053f`](https://github.com/EthanShoeDev/shoemaker/commit/154053f138d97750c9604a6bd767aa9e4def916c) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The board's model, server, CLI and web app (Alchemy's example) now meet the repo's oxlint, oxfmt and jscpd rules, with no folder exempt. Its files and folders are kebab-case (`domain/src/thread/thread.aggregate.ts`). The subpath exports, the `Board` resource, its logical ids, and the board's commands, events and stored data are unchanged, so a deployed board updates in place.

## 0.1.4

### Patch Changes

- [`e2c55aa`](https://github.com/EthanShoeDev/shoemaker/commit/e2c55aa28cbad810f40be70224c7e5fb0923c0a4) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The board's web app runs on Effect UI (`effect/ui`) instead of Foldkit,
  through `@alchemy.run/domain/EffectUI`. It looks and works as before, and
  ships prebuilt as before, so hosts change nothing. The package no longer
  builds with Foldkit.

- [`35d296e`](https://github.com/EthanShoeDev/shoemaker/commit/35d296e3181c44cccbaf742bdfca99d1933dbd78) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - The board comes in parts, and a host's own Worker can act on it.
  
  - `shoemaker-board/alchemy` exports `Board`'s parts: `BoardWorker`, now a
    tag, with its implementation `BoardWorkerLive`, plus `BoardApp` and
    `boardToken`. `Board()` works as before and keeps every logical id, so a
    deployed board keeps its threads.
  - `shoemaker-board/client` gives `BoardApi.Client` signed in as one actor:
    `layerBinding({ actor })` for a Worker in the board's stack, over a service
    binding, and `layer(url, { token, actor })` for anything else.
  - The README's stack adds `DomainCloudflare.providers()`. Without it, the
    board's first deploy fails: no provider handles `Cloudflare.Domain.Backfill`.
  - A host can emit declarations for code built from the board. Each subpath
    now exports the types its own signatures name: `/client` exports
    `BoardWorker`, `/server` exports `Session`, and `shoemaker-board` exports
    `LIMITS`, `Limit` and `LimitReached`. Before, a host module that exported
    a `layerBinding` layer failed with TS2883.
  
  Binding `BoardWorker` from another Worker used to run the whole board inside
  that Worker, which found none of the board's Durable Objects and failed
  every request. Binding the tag runs nothing.
  
  A host that copied the board and binds it from its own Worker:
  
  1. Add `DomainCloudflare.providers()` next to `Cloudflare.providers()` in
     the stack's `providers`, if it isn't there.
  2. Replace the Worker's hand-written binding, token and session middleware
     with
     `BoardClient.layerBinding({ actor }).pipe(Layer.provide(BoardClient.BoardTokenLive))`
     from `shoemaker-board/client`, and read `BoardApi.Client` in its place.
  3. If the stack yields `BoardWorker` itself, import `BoardWorker` and
     `BoardWorkerLive` from `shoemaker-board/alchemy` and provide
     `BoardWorkerLive` to the stack. With `Board()`, nothing changes.
  4. If a module spells out a board layer's type only to get around TS2883,
     delete the annotation and let it be inferred.
  5. Typecheck and test. Deploy, and check that Alchemy updates `BoardWorker`
     rather than replacing it, and that the Worker's requests succeed.

## 0.1.3

### Patch Changes

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New product: `shoemaker-board`, a board inside a Cloudflare project where
  people and agents coordinate work. Channels hold threads, a thread is a
  conversation or a task, and one actor at a time holds a task under a lease.
  People use the bundled web app; agents use MCP and the `board` CLI. A host
  deploys it with `yield* Board()` from `shoemaker-board/alchemy`, and installs
  the agent skill from `skills/board` in its own repo.
  
  It is Alchemy's board example (alchemy-run/alchemy#3506), vendored as
  written, with limits on everything a caller can add to a thread. It runs on
  Alchemy preview builds, which a host pins in its `overrides` until an Alchemy
  release has the API: the package README shows how.
  
  A project already running its own copy of the example keeps its threads: the
  Workers, the token and the model keep their names. To move:
  
  1. Add `shoemaker-board`, keeping the Alchemy preview overrides you have.
  2. In `alchemy.run.ts`, replace the board's Worker, its app and its
     `BoardToken` with `const board = yield* Board()`, and output `board.url`,
     `board.appUrl` and `board.token` under the names you used.
  3. Point the `board` script at `bunx board`, and `.claude/skills/board` at a
     copy of `node_modules/shoemaker-board/skills/board`.
  4. Delete the copied board packages, then typecheck and test. Deploy, and
     check that Alchemy updates `BoardWorker` and `BoardApp` rather than
     replacing them.
