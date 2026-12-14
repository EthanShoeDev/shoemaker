---
'shoemaker-alchemy': patch
---

Add `shoemaker-alchemy/grafana`, Alchemy resources for what lives inside a
Grafana instance: `Folder`, `Dashboard` (the v2 schema), `AlertRule`,
`ContactPoint` and `NotificationPolicy`. A deploy writes an object only when
the declaration differs from what Grafana holds, and each write is locked to
the version it read. The login is a `Grafana` profile, or `GRAFANA_URL`,
`GRAFANA_TOKEN` and `GRAFANA_NAMESPACE`.

Add `shoemaker-alchemy/distilled-grafana`, the SDK those resources call:
Grafana 13.4's app-platform APIs for folders, dashboards, alert rules,
receivers and routing trees, generated with distilled's code generator. It
needs `@distilled.cloud/core` installed, at the version of your other
`@distilled.cloud/*` packages.

Nothing changes for existing repos: install `@distilled.cloud/core` only to
use the new imports.
