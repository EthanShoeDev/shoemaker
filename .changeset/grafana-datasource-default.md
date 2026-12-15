---
'shoemaker-alchemy': patch
---

`Grafana.DataSource` takes `isDefault`: whether it's the org's default data
source, the one Explore and a new panel start on. Grafana keeps one, so making
this one the default unsets the last. Absent, the stack leaves it as Grafana
has it; before, an update through the classic API reset it, and one through
the app-platform API dropped the data source's labels and annotations, its
default label among them. Updates now keep them.
