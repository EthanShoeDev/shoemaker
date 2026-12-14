---
'shoemaker-board': patch
---

The board's model, server, CLI and web app (Alchemy's example) now meet the repo's oxlint, oxfmt and jscpd rules, with no folder exempt. Its files and folders are kebab-case (`domain/src/thread/thread.aggregate.ts`). The subpath exports, the `Board` resource, its logical ids, and the board's commands, events and stored data are unchanged, so a deployed board updates in place.
