---
'shoemaker-alchemy': patch
---

Add `Ssh.connectPerCall` to `shoemaker-alchemy/ssh`, for a provider that
manages a device over SSH. It takes `Ssh.connect`'s options and returns `exec`
and `run`, each call on a new connection.

- `password` and `sudoPassword` are `Config`s, read once on the first call, so
  building the provider's layer needs no secrets.
- `maxConnections` caps the connections open at once.
- `run` returns stdout, and fails with the new `Ssh.CommandFailed` on a
  non-zero exit.
