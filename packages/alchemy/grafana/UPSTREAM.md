# `grafana/`: a provider Alchemy doesn't have

Upstream: nothing for what lives inside a Grafana instance. Alchemy's AWS and
Azure packages manage hosted Grafana workspaces, which make an instance; these
resources write into one, self-hosted or Grafana Cloud. No upstream issue or
pull request asks for them.

Written against Alchemy `2.0.0-beta.88`, after `gitea/`'s login and provider
layout, and against Grafana `v13.4.0`. The calls go through
[`distilled-grafana/`](../distilled-grafana/UPSTREAM.md), the app-platform SDK
generated here. `src/` would be an upstream `packages/grafana/src/`, once
brought to upstream's style (below).

| Resource                     | API                                          |
| ---------------------------- | -------------------------------------------- |
| `Grafana.Folder`             | `folder.grafana.app/v1`                      |
| `Grafana.Dashboard`          | `dashboard.grafana.app/v2`                   |
| `Grafana.AlertRule`          | `rules.alerting.grafana.app/v1beta1`         |
| `Grafana.ContactPoint`       | `notifications.alerting.grafana.app/v1beta1` |
| `Grafana.NotificationPolicy` | `notifications.alerting.grafana.app/v1beta1` |
| `Grafana.DataSource`         | `<type>.datasource.grafana.app/v0alpha1`, or the classic `/api/datasources` |

## Choices

- **Write only on a difference.** A deploy compares what the stack declares
  with what Grafana holds and writes nothing when the declared fields match.
  Grafana fills in fields of its own (query defaults, receiver settings), and
  rewriting an alert rule resets its evaluation, so a rule that's firing
  would notify again on an unrelated deploy. The test proves an adopting
  deploy leaves every object's `resourceVersion` alone.
- **Durations as Grafana stores them.** An alert rule's `for: "5m"` reads
  back `"5m0s"`. Durations are put in Go's form before comparing.
- **Optimistic locking.** Each update sends the `resourceVersion` it read, so
  an edit made in the UI between the read and the write fails the deploy
  rather than being overwritten.
- **Secure settings.** Grafana never returns a contact point's secure
  settings (a webhook URL, an API key), only their names. The resource keeps
  a SHA-256 digest of the declared settings and writes when that changes. A
  secure value edited in the UI stays until the declaration changes.
- **Ownership.** Grafana records nobody as an object's maker, so one already
  there needs `--adopt`, as `gitea/` does.
- **The policy tree is never deleted.** Grafana has one tree per org.
  Removing `NotificationPolicy` from the stack leaves it as it is, since
  deleting it would send every alert to the default contact point.
- **Data sources on the newest API, the classic one where it's missing.**
  Each plugin serves its data sources in its own group,
  `<type>.datasource.grafana.app/v0alpha1`, experimental in 13.4 and served
  only with the `datasource.useNewCRUDAPIs` feature toggle. That API can set
  `readOnly`, which keeps the UI from changing what the stack manages, so
  `readOnly` defaults to `true` there. The classic `/api/datasources` works on
  every Grafana, Grafana Cloud included, but can't set `readOnly`.
  `Grafana.providers({ dataSources })` picks one: `auto` (the default) asks
  Grafana whether it serves the plugin's group, `app-platform` and `classic`
  force one. `readOnly: true` declared where the classic API is used fails
  the deploy rather than being dropped.
- **Data source writes wait out the second.** Grafana stamps a data source's
  writes to the second, and a plugin reloads its settings only when that
  stamp changes. A write followed by another within the same second leaves
  queries on the first one's settings, old secrets included. Each write is
  followed by a wait for the next second.
- **A service account's create goes through the classic API.** Grafana 13.4's
  new data source API fails a create by a service account (it parses
  `service-account:<n>` as a user's number, in
  `pkg/registry/apis/datasource/plugincontext.go`). Reads, replaces and
  deletes work. The SDK types the failure as `ServiceAccountCreateRejected`,
  and the provider creates through the classic API, secrets included, then
  replaces the object to set `readOnly`. Delete that fallback once a Grafana
  release creates for a service account.
- **Dashboards on v2.** The v2 schema (`elements` placed by a `layout`) is the
  one Grafana's dynamic dashboards are written in. A v1 (classic JSON)
  dashboard is not supported.
- **The instance is part of the login.** `GRAFANA_URL`, `GRAFANA_TOKEN` and,
  on Grafana Cloud, `GRAFANA_NAMESPACE` (`stacks-<id>`; `default` otherwise).

## Tests

`test/grafana.test.ts` deploys to Grafana in Docker (`grafana/grafana`, at
the version above) and is skipped where Docker isn't running. Data sources
are tested on a Grafana with the feature toggle (the new API) and one without
(the classic API), each querying a stand-in Prometheus that records the
credentials Grafana sends, which is how a rotated secret is proven to reach
the plugin. The app-platform
APIs answer with Kubernetes semantics that a hand-written fake would only
guess at, so here the test runs against the real server, as
`test/ssh-provision.test.ts` does against a real `sshd`.

## Porting back to a pull request

Here the folder meets this repo's oxlint, oxfmt and jscpd. A port into an
upstream pull request undoes these:

1. Rename files to upstream's PascalCase: `alert-rule.ts` → `AlertRule.ts`,
   `auth-provider.ts` → `AuthProvider.ts`, `compare.ts` → `Compare.ts`,
   `contact-point.ts` → `ContactPoint.ts`, `credentials.ts` →
   `Credentials.ts`, `dashboard.ts` → `Dashboard.ts`, `data-source.ts` →
   `DataSource.ts`, `duration.ts` →
   `Duration.ts`, `folder.ts` → `Folder.ts`, `notification-policy.ts` →
   `NotificationPolicy.ts`, `pages.ts` → `Pages.ts`, `providers.ts` →
   `Providers.ts`. Fix the relative imports.
2. Import the SDK from its package instead of
   `shoemaker-alchemy/distilled-grafana`.
3. Native methods where this repo asks for `effect/Array`, `effect/String`
   and `effect/Record`.
4. Format with upstream's `.oxfmtrc.json` and run its `oxlint` with
   `typeAware`.

## Deleted when

Alchemy ships a Grafana provider for folders, dashboards, alerting and data
sources.
Compare its props and attributes with these, and change the imports. If its
resource types aren't these, deploy the new ones with `--adopt`, after
removing the old ones from state rather than destroying them.
