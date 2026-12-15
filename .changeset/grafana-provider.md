---
'shoemaker-alchemy': patch
---

Add `shoemaker-alchemy/grafana`, Alchemy resources for what lives inside a
Grafana instance: `Folder`, `Dashboard` (the v2 schema), `AlertRule`,
`ContactPoint`, `NotificationPolicy` and `DataSource`. A deploy writes an
object only when the declaration differs from what Grafana holds, and each
write is locked to the version it read. The login is a `Grafana` profile
(`alchemy profile edit --add Grafana`), or `GRAFANA_URL`, `GRAFANA_TOKEN` and
`GRAFANA_NAMESPACE`.

`DataSource` writes through Grafana's newer data source API where Grafana
serves it (13.4, with the `datasource.useNewCRUDAPIs` feature toggle), and
there marks the data source `readOnly` so the UI can't change it. Elsewhere,
Grafana Cloud included, it writes through the classic `/api/datasources`.
`Grafana.providers({ dataSources: 'app-platform' | 'classic' })` forces one.

Add `shoemaker-alchemy/distilled-grafana`, the SDK those resources call:
Grafana 13.4's app-platform APIs for folders, dashboards, alert rules,
receivers, routing trees and data sources, plus the classic data source API, generated with distilled's code generator. It
needs `@distilled.cloud/core` installed, at the version of your other
`@distilled.cloud/*` packages.

Nothing changes for existing repos: install `@distilled.cloud/core` only to
use the new imports.
