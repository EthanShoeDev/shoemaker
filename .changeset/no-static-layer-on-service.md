---
'shoemaker-oxlint-config': patch
---

`@effect/tsgo` 0.78.0 brings a new rule, `effecttsgo/no-static-layer-on-service`,
that reports a layer kept as a static member of a service class
(`static readonly layer = ...`): bundlers cannot tree-shake it, so it ships
wherever the service is imported. It is an error, like the rest of its preset.
The same release stops reporting assignments to `process.env` under
`effecttsgo/process-env-in-effect`. A new library package's starter service
now exports its layer as `<Service>Live`.

Existing repos, in order:

1. Bump the shoemaker packages to this release, run `bun install`, then
   `bun run shoemaker:sync`.
2. For each layer `bun run lint:check` reports, move it out of the class to a
   module-level export next to it: `static readonly layer = Layer.x(Foo, ...)`
   becomes `export const FooLive = Layer.x(Foo, ...)` after the class, and
   `static readonly layer = this.toLayer(...)` becomes
   `export const FooLive = Foo.toLayer(...)`. A layer that takes options
   becomes a function, `export const fooLayer = (options) => ...`. Rewrite
   every `Foo.layer` to the new name and import it where it is used.
3. Delete each `oxlint-disable` comment for `effecttsgo/process-env-in-effect`
   that is now reported as an unused directive. Where a comment names other
   rules too, remove only this one.
