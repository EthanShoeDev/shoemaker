---
'shoemaker-admin': patch
---

The admin's layers are module-level exports, so bundlers can tree-shake them:
`AdminAccess.layer(options)` is now `adminAccessLayer(options)` (from
`shoemaker-admin/server`), and `AtomicWrites.layer` is now `AtomicWritesLive`
(from `shoemaker-admin/sql`).

Existing repos: rewrite each `AdminAccess.layer(` to `adminAccessLayer(` and
each `AtomicWrites.layer` to `AtomicWritesLive`, importing the new names from
the same entry points.
