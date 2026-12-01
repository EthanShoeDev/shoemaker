---
'shoemaker-admin': patch
---

`adminPlugin(defineAccess(...))` typechecks against the published package, and
its result can be exported from a project that emits declarations.

- 0.1.1's declarations wrote `defineAccess`'s `ac` out as an object type, which
  TypeScript could not match to Better Auth's `AdminOptions['ac']`. It is now
  Better Auth's own `AccessControl` type.
- `adminPlugin` returns the new exported type `AdminPlugin`, so
  `export const plugin = adminPlugin(access)` no longer fails with "cannot be
  named" (TS4023, TS2883). `AdminPluginBrand`, `GuardedOptions` and
  `PluginAccess` are exported too.

Existing repos that worked around it with casts or a hand-written plugin type:

1. Update `shoemaker-admin` and run `bun install`.
2. Where `adminPlugin` is called, pass the access object directly
   (`export const plugin = adminPlugin(access)`). Delete the casts of
   `access.ac` and `access.roles` to `AdminOptions[...]`, any hand-written
   type for the plugin, their comments, and any lint disable on them, along
   with an `AdminOptions` import nothing else uses.
3. Run the repo's typecheck.
