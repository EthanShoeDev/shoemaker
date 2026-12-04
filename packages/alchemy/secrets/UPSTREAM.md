# `secrets/`: `Secret` definitions (shoemaker's own)

Status: **shoemaker's own**. Alchemy has no notion of a secret's definition:
its `secrets` list says where values come from, and `Config` reads say which
names code needs. This folder adds the definition (a `Config` carrying a
description, schema, stages and who fills it) that `alchemy-shell check` and
`set` work from.

It imports only `effect`, so Worker bundles can use it. If Alchemy ships
definitions of its own, a host switches by replacing `Secret.redacted` and
`Secret.string` with upstream's and pointing `secretDefinitions` at them.
