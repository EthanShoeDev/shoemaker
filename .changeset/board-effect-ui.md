---
'shoemaker-board': patch
---

The board's web app runs on Effect UI (`effect/ui`) instead of Foldkit,
through `@alchemy.run/domain/EffectUI`. It looks and works as before, and
ships prebuilt as before, so hosts change nothing. The package no longer
builds with Foldkit.
