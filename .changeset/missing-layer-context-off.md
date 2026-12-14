---
'shoemaker-oxlint-config': patch
---

Turn off `effecttsgo/missing-layer-context`. Since `@effect/tsgo` 0.78.0 it
sometimes reports a false "Missing 'unknown' in the expected Layer context",
depending on which checker lints the file. The rule only rewords TypeScript
errors, so a real missing layer requirement still fails the type check.
