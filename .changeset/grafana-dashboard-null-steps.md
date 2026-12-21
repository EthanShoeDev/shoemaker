---
'shoemaker-alchemy': patch
---

`Grafana.Dashboard` takes a dashboard Grafana exports as it is: a threshold
step's `value`, and a range mapping's `from` and `to`, may be `null`
(-Infinity, or +Infinity for `to`). Grafana's API documents typed them as
numbers, though its own exports give every base threshold step
`value: null`, so an exported dashboard failed to typecheck.
