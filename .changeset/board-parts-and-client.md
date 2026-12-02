---
'shoemaker-board': patch
---

The board comes in parts, and a host's own Worker can act on it.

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
