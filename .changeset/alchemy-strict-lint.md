---
'shoemaker-alchemy': patch
---

All of `shoemaker-alchemy` now meets the repo's oxlint, oxfmt and jscpd rules, with no folder exempt. Imports and behavior are the same; for code that reaches into the package:

- Errors (`StoreError`, `StackSecretsError`, `MissingSecretsError`, `InvalidStageError`, `SecretInputError`, `SecretDefinitionsError`, `UnloadedSecretError`, `InvalidTimeoutError`, `LoadTimeoutError`) are `Schema.TaggedError`s, built with `X.make({ … })` rather than `new X({ … })`. Their tags are unchanged, so `catchTag` code keeps working.
- A stack `secrets` entry that fails to build under `alchemy-shell` fails with `SecretsEntryError`, carrying the provider's message, in place of the provider's own error.
- `loadStackSecrets`'s result carries the built `services` its stores run with, and `setSecret` takes a `Collection<StoreServices>`.
