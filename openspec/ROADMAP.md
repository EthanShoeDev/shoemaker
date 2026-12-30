# Roadmap

What comes after the open changes. Nothing here is specified yet: each entry becomes its own OpenSpec change once the one before it is used by a real project, revised with what that taught. Delete an entry when its change is proposed.

## Direction

What every change here leans toward, decided 2026-12-13:

- **Effect UI is the web framework.** Foldkit is gone (`retire-foldkit`).
- **Effect-native options beside proven ones.** For data and auth, the mature library stays first-class and the default, and an Effect-native one is offered to try: Drizzle and effect-orm, Better Auth and Yielded Auth. Trying one never retires the other. Drizzle keeps its place on its merits: a native Effect query API, adapters in Better Auth, Yielded and Alchemy, many databases, `drizzle-kit push`, and mature docs. effect-orm is there because table schemas as Effect Schemas are worth trying. Making it a fair trial may mean building in what Drizzle already gives.
- **A choice, not a migration.** Every library choice (auth, ORM) is an option a project picks. Shoemaker holds each option's versions in step, and its shared code sits behind ports, so the products work over either. Moving an existing project between options is the project's own work, guided by numbered changeset steps, never a migration shipped from here.
- **The schema in code is the truth.** Databases follow it by a guarded push; no project writes or reviews migration files. Shoemaker's products keep their own migrations, which no project sees.
- **Build what's missing, near upstream.** When an upstream library lacks something, shoemaker builds it in a package of its own: upstream's code taken at a commit (whether code that keeps tracking upstream is held to this repo's rules or kept in upstream's style is open: `vendor-effect-orm`), its differences listed, upstream's name kept for imports through a catalog alias. Prerelease and release-candidate pins are fine, held to one release by sync.

## Open changes

| Order | Change | Needs | Ends in |
| --- | --- | --- | --- |
| 1 | `add-admin-core` | | bim-as-code's admin, on the package |
| 2 | `extend-admin-users` | 1 | the React project |
| 3 | `add-error-tracking` | 1 | bim-as-code: one email for a real failure, inside known limits |
| 4 | `add-feature-flags` | 1 (2 to adopt in the React project) | one real flag |
| 5 | `add-agent-board` | | bim-as-code's board, on the package |
| 6 | `retire-foldkit` | | no Foldkit in the CLI or its plans |
| 7 | `pin-auth-families` | | every synced repo on one Better Auth release |
| 8 | `add-admin-yielded` | 1, 7 | bim-as-code on Yielded Auth, admin unchanged |
| 9 | `vendor-effect-orm` | | a trial: one bim-as-code store on effect-orm |
| 10 | `add-schema-push` | | the Postgres and React projects without migration files |

2, 3 and 4 are independent after 1, except that 4's adoption needs 2. 5, 6, 7, 9 and 10 are independent of all the others. 8 needs 1 archived and 7 released. Archive 1 before 2, because 2 adds to a capability that 1 creates.

## The first full plan

Entries were first written as one change with complete requirements, scenarios and tasks. They are starting points, not commitments, and some rest on decisions since changed (below). Read them with:

```sh
git show 13d9f0b:openspec/changes/add-shoemaker-products/design.md
git show 13d9f0b:openspec/changes/add-shoemaker-products/tasks.md
git show 13d9f0b:openspec/changes/add-shoemaker-products/specs/<capability>/spec.md
```

"Was step n" below is the step number there. Changed since:

- Error issues are plain SQL, not a `domain` aggregate, so telemetry runs on any target and every API is an `HttpApi`. Its decisions 5 (RPC adapter) and 13 (lifecycle, Cloudflare only) no longer hold.
- Errors come before flags.
- Products have their own changesets group.
- Events have their own database, one collector per project decides what is stored, and every use has a limit (`usage-limits`). The per-minute cap in SQL no longer holds.
- A migration and its record are one unit; `IF NOT EXISTS` is no longer needed.
- Edgehog's projects and keys are configuration.

## Next

### Shared pages (was step 4)

Effect UI and React pages for users, audit, issues and flags, over headless state in `/client`. Each is exported whole, as parts (details, actions, a table that takes extra columns) and as state. Effect UI and React use clients of the same `HttpApi`. The conversion project ports its admin to Effect UI before it can use them.

- Specs: `admin-app`, all of it; from `admin-user-management` "Project data about users stays in the project", the plan column (its API half is in `add-admin-core`); unsupported operations hidden in the UI. `MODIFIED`: "Products describe themselves" covers pages too.
- Colors come from the host's tokens, Tailwind classes through `@source`. React is an optional peer; Effect UI ships in `effect`, already a peer.
- Wait until the hand-written issues and flags pages exist.

### The conversion project's admin

Its admin moves to Effect UI, then adopts `shoemaker-admin` as `add-admin-core` describes for it: upgrade pins, add the package and `access.ts`, mount, switch its admin API to the core and its users pages to the users client (plan data from its own endpoint), move `ADMIN_EMAILS` to the remote secrets store, remove the old code. Then Ethan deploys and confirms the admin works with its old audit entries.

- Needs `retire-foldkit`'s porting steps followed in that project first.

### Generators (was step 5)

Config gains `auth`, an `admin` role on an app and a `modules` map; `init`, `sync`, `add`, `adopt` and `doctor` understand them. Configs without these keys keep their meaning. Generate only wiring that has worked by hand.

- `auth: 'better-auth' | 'yielded'` picks the library. Each value seeds a server, a client and the admin's adapter, from what bim-as-code (Yielded, `add-admin-yielded`) and the React project (Better Auth) run. Versions are already held by `pin-auth-families`. `adopt` infers the value from dependencies, and `doctor` compares the two. A repo holding both families is mid-move and is reported, not refused.
- Specs: `product-generation`, less the scenario that refuses errors off Cloudflare.
- `sync` owns small `products.gen.ts` files beside the Stack, in the API app and in the admin app. Seeds import them once; existing repos get that line as numbered changeset steps, and `doctor` checks for it. `alchemy.run.ts` is a seed file, `Contribution` cannot add to it, and two generators may not emit one path unless it is a JSON merge.
- Product generators sit in `packages/cli/src/generators/products/`. A `/shoemaker` subpath in a product would be a package cycle `^build` cannot order.
- Products need their own version constant in `versions.ts` and their own `doctor` check: today's derive every `shoemaker-*` range from the CLI's version.
- Adopts: bim-as-code, the conversion, React and Expo projects.
- Under `alchemy dev` cookies stay on localhost; deployed they cross subdomains. A TanStack Start admin gets the forwarding route, an Effect UI one the zone route.
- Generate the ingest Worker's edge rule only into a ruleset the project owns, since Alchemy's resource owns a zone's whole phase. `doctor` reports an ingest Worker with a `workers.dev` address and no such rule.

### Database and ORM selector

A project picks the database and SQL library of an API, and its schema reaches the database by push. Independent of the products. What the candidates do is under "Open question: the SQL library"; push is `add-schema-push`, and effect-orm is `vendor-effect-orm`.

- Options: `drizzle` (the default), `effect-orm` (shoemaker's build, to try), and none, which is plain `SqlClient` and what a config without the key means.
- Shoemaker generates no database today, so the database is the first choice and the ORM the second. One key on an `effect-api` app holds both, say `database: { kind: 'd1', orm: 'drizzle' }`: an API owns its database, and one repo may have several. `schema.ts` refuses pairs that cannot work, as it does for `api`.
- D1 on a `worker` API comes first, since most projects run it. Postgres follows, and brings a second runtime and a dev database.
- Generated: the dependencies, a schema with one table, one query through the existing `HttpApi`, a test on local SQLite or Miniflare, the push Action in the stack and a `db:push` script, and an `AGENTS.md` line naming the library. No migrations folder. Schema and queries are seeds, so switching library later is work by hand.
- Push needs an engine per library: Drizzle's from `add-schema-push`, effect-orm's from "effect-orm push" below. With `orm` none there is nothing to push from, so the project keeps its own SQL.
- `adopt` infers the option from dependencies. `doctor` compares it with them.
- Products work with every option: they use `SqlClient` only, and push never touches their tables.
- With `auth`, an auth library's tables are part of the schema when its adapter supports it (Better Auth's Drizzle tables, Yielded's managed Drizzle tables), and otherwise its own. D1 gives Better Auth the raw binding under every option.
- Versions: `drizzle-orm` 1.0 is under `rc` on npm; `latest` is 0.45. With `pin-auth-families`, the updater can follow a named dist-tag, so `drizzle-orm` and `drizzle-kit` follow `rc` until 1.0 is `latest`.
- A preset per option in `packages/cli/test/presets.ts`.
- Drizzle is the default because it already has everything around it: auth adapters, Alchemy, many databases, push. effect-orm is offered because its tables are Effect Schemas, which Drizzle's can't be. It waits for no upstream release; where it lacks what a project gets from Drizzle, shoemaker's build adds it. Whether it ever becomes a default is judged from trials, not decided here. The key is designed for both at once.

### effect-orm push

`add-schema-push` for effect-orm, so a project trying effect-orm keeps the push workflow it has with Drizzle. Only if `vendor-effect-orm`'s trial makes effect-orm worth keeping.

- In `shoemaker-effect-orm`: SQLite introspection (upstream reads a live Postgres for `verify --schema`, but `pull` and SQLite introspection exist only for ClickHouse), and a push that diffs definitions against the live database and applies through the same guard: data-losing statements refused unattended, renames declared.
- The push Action gains an effect-orm engine. Specs: `schema-push` `MODIFIED`: "Postgres and D1 behave the same" covers both engines.
- Needs `vendor-effect-orm` and `add-schema-push`. Ends in bim-as-code dropping its SQL files for one store.

### Agents (was step 6)

Keys that belong to a user, MCP and a CLI for issues.

- Specs: `admin-access` keys, names, "A ban stops every credential", "Every transport enforces the same rules"; `error-tracking` "People and agents use the same commands"; `product-generation` agent setup. `MODIFIED`: "Admin endpoints require a current session" also accepts a key; "Every admin write is recorded" also records the agent's name.
- Each request is allowed only what the key and its owner's current roles both allow, less a fixed set that needs a person. Keys come from the admin API, because Better Auth lets only server code set their permissions. Whether Yielded Auth offers keys hasn't been checked; if it doesn't, the admin keeps them itself, behind the same API. A name is a label; claims belong to key and name together.
- An MCP client needs an HTTP 401 that a tool's middleware cannot give, so MCP gets a gate over the access core. Tools and CLI commands are written over the same `HttpApi`, with Effect's `McpServer` and `effect/cli`.
- An MCP client sends an unset variable as its literal text, so names are validated.
- The conversion project already has keys and OAuth for its customers, and a ban does not end those. If it needs that sooner, "A ban stops every credential" moves ahead of the rest.
- A key has its own rate, so an agent in a loop can't run up reads.
- Considered and refused: one shared token with a self-declared name.
- The board (`add-agent-board`) runs on exactly that for now, behind its `Session` middleware, as its interim default. Once keys exist, it is the first transport to accept them (below).

### The board's identity

`shoemaker-board` signs callers in with one shared token per stage and a self-declared name. Next for it: a `Session` over the admin's access core, so a key's owner is the actor and a ban reaches the board, and `Board` taking it in place of the token.

- Specs: `agent-board` "The identity check can be replaced" in use; `product-composition` "Products share the host's admin auth" met. `MODIFIED`: "A shared token identifies callers for now" becomes the fallback for hosts without the admin.
- Needs Agents' keys. The web app signs in through the host's admin session instead of `/api/session`.
- The board's code is Alchemy's example, held to this repo's rules; the new `Session` lives in the package's own `src/`, so the folders taken from the example stay close to it for porting upstream changes.

### Errors from browsers and mobile (was step 7)

Source maps, resolve in a release, archive, merge and split, filters, spikes and webhooks.

- Specs: the rest of `error-tracking` and the Sentry part of `telemetry-ingest`. `MODIFIED`: "Issues have a lifecycle" gains the archived state; "Regressions are real" also considers when a delayed occurrence happened; "Alerts" gains regressions, leaving the archive and an interval; "Secrets are removed before storage" runs again after mapping; "Sentry SDKs are slowed precisely" is readable by a browser.
- A browser's key is public, so this is where floods by strangers begin. `usage-limits` gains limits by address and by origin, and the edge rule is required, before the first browser sends.
- Maps are keyed by debug ID, which the SDKs already send. Sentry's MIT bundler plugin can insert the ids with uploading turned off; we write the uploader. Nothing is fetched from the web.
- Mapping comes before grouping. Grouping gains the normalized source line where a map gives one, as a new rules version.
- Maple does it the other way: it stores the minified stack, maps it when an issue is read, and regroups through a merge rule that waits up to an hour for a map (`packages/backend/src/services/sourcemaps/`, `packages/sourcemaps`, MIT). Its browser SDK reports one error object once a page and redacts credentials in URLs (`packages/browser`, MIT).
- Archive conditions and merges are several rows: conditional updates and ordered, repeatable steps, since D1 has no transactions.

### Flags evaluated remotely (was step 8)

[OFREP](https://github.com/open-feature/protocol) endpoints for browsers and mobile over the same evaluator. Depends only on `add-feature-flags`, so it can move up.

- Specs: `feature-flags` "Clients evaluate remotely". `MODIFIED`: "A project key only sends" also allows reading evaluated flags.
- Every page view may ask, so it needs limits by key and address, answers from memory, and the polling advice of the protocol, with its worst case in the same test.
- Where OFREP's schema and examples disagree, accept both and send what the pinned community providers accept.

## Later

- **Ending a user's sessions** (was in step 1): no admin offers it yet. Better Auth's `revoke-user-sessions` does not check that the user exists, and OAuth grants must end too.
- **Analytics** (was step 9): capture from the official PostHog SDKs, trends, people, and warnings as storage fills up. Specs: `product-analytics` less funnels and retention, the PostHog part of `telemetry-ingest`, `telemetry-storage` "Nearing capacity is visible". `MODIFIED`: "Queries are structured" and "One event shape" gain its queries and the session case; clocks are corrected, beyond replacing impossible times. Until PostHog flags exist, `posthog-js` gets an empty, valid answer. Events are kept in detail, unlike repeated errors, so the row and size limits need their own design first: batches written as one row, sampling, or Iceberg from the start, which on Cloudflare is now Basin (below). Maple keeps one `product_events` table fed by `track()`, an HTTP endpoint and span attributes, and counts a person as the user id or else the visitor id (`docs/product-events-funnels.md`, `docs/product-events-catalog.md`).
- **Deeper analytics and experiments** (was step 10): funnels, retention, exposures, experiments, PostHog flags, telling clients of changes. Specs: the rest of `product-analytics` and `feature-flags`. Open: how significance is judged, and which push mechanism, since standing connections cost money on Durable Objects.
- **Replay** (was step 11): recording, playback with its own permission and audited viewing, context beside errors. Specs: `session-replay`, `error-tracking` "Context beside the error". `MODIFIED`: "Data expires" covers blobs; "A missing choice fails before requests are served" gains a missing blob store. The largest data of all: sampling on by default, and limits on sessions, chunks, bytes and object writes a day. Maple's recorder masks every input by default and keeps a buffer that is sent only on an error (`docs/browser-sdk.md`, `packages/browser-session`).
- **Larger backends** (was step 12): Iceberg, ClickHouse, moving between them. Specs: the rest of `telemetry-storage`. On Cloudflare, Basin answers reads, so DuckDB is needed only off Cloudflare. Retention and erasing a person, which Basin SQL can't do, can run in a Durable Object (OpenHawk, below). Maple swaps Tinybird, ClickHouse and chDB behind one driver, all one SQL dialect, and refuses any query whose top-level filter lacks the tenant (`packages/query-engine/src/execution/`).
- **Issue tracker** (was step 13): a second product, that plans work for people: projects, priorities, cycles and history. Here `domain` fits, since a claim needs one place that decides. Specs: `issue-tracker`, `product-composition` "Products link by reference".
  - It is not the board (`shoemaker-board`), which is a chat where agents and people claim and hand on work. An issue may link to board threads by id, as a reference the board doesn't need to know about, so either can be used without the other.
  - `domain` RPC needs its own adapter over the access core. `MODIFIED`: "Products share the host's admin auth" gains an RPC call.
  - [`cloudflare-ai-issues`](https://github.com/alchemy-run/alchemy/tree/7cf8e82ebf/examples/cloudflare-ai-issues) is a reference for agents that work on an issue. Agents that trigger agents need a limit on depth and on runs.
  - Open: whether it works offline. Claims never do.
- **OAuth for MCP clients** (was in step 13), after one project's existing implementation. Specs: `admin-access` "MCP clients can sign in through the browser".
- **A shared product package** (was in step 13): once another product proves what is common.
- **Theme tokens for Effect UI native**: an `effect-ui-native` app styles with plain objects, so it reads none of `packages/theme`. Sharing the tokens needs them as values (a generated TypeScript module from `tokens.css`, or the reverse) rather than Tailwind classes.
- **Effect UI on macOS**: `@effect/ui-native` also runs on react-native-macos (upstream's `examples/native-macos`), which no generated app targets yet.

## Open question: traces

Performance tracing was out of scope. It is open, because Effect programs already have spans and errors already carry trace ids. Before deciding:

- Effect has an OTLP exporter, and a proxy that forwards payloads undecoded, so receiving OTLP needs a decoder of ours. `shoemaker-spanoptic` shows spans in process and receives none.
- Spans outnumber errors by orders of magnitude, so the storage and sampling that suit errors may not suit them.
- The alternative is linking an error's trace id to a tracing service the project already has.

Found 2026-11-30, not decided:

- Cloudflare traces Workers, its platform included, nests custom spans in them, and exports to any OTLP endpoint. It takes no OTLP from outside Cloudflare, so a server elsewhere can't send it spans. From 2026-12-01 Workers Paid includes 50 GB of logs and traces a month, then $0.25/GB, kept seven days ([pricing](https://developers.cloudflare.com/observability/pricing/)).
- [Maple](https://github.com/MapleTechLabs/maple) is an OTLP backend on Effect, Alchemy and Foldkit (`.external/references/maple`). Self-hosted it is one container with an embedded ClickHouse and a volume: one tenant, no alerting, always on (`apps/landing/src/content/docs/self-hosting.md`). That is the standing cost Edgehog exists to avoid. Its `maple start` runs the same on a laptop, as a local OTLP viewer.
- Leaning: Edgehog stores no traces. Workers use Cloudflare's tracing, which costs nothing more on a plan the project already pays. A server elsewhere already runs on a machine and can send to Maple's container beside it. Edgehog keeps trace ids on events, so an error links to either.

## Found: Cloudflare Basin

Read 2026-12-14 ([announcement](https://blog.cloudflare.com/cloudflare-basin), [docs](https://developers.cloudflare.com/basin/)). Generally available since 2026-10-01, renaming Cloudflare Pipelines, R2 Data Catalog and R2 SQL; their old names and APIs still work. Needs Workers Paid; Catalog and SQL need an R2 subscription.

| | |
| --- | --- |
| Pipelines | A Worker binding (`pipelines` in wrangler config, `send(records)`) or an HTTP endpoint writes to a stream; SQL transforms it into a sink. A structured stream accepts an invalid event and drops it, shown only in metrics. Up to 1 GB/s a stream, 5 MB a request, 20 streams, sinks and pipelines an account. Ingest is free; transforms and sinks include 50 GB a month, then $0.04/GB and $0.06/GB to Iceberg, uncompressed. A sink commits every roll interval: 60 seconds at least, 300 by default |
| Catalog | A managed Iceberg REST catalog that any Iceberg engine reads. 1 million operations a month, then $9 per million. Compaction is billed when turned on, snapshot expiration is free |
| SQL | Read-only: joins, windows, `GROUP BY`, grouping sets, CTEs, no `INSERT`, `UPDATE` or `DELETE`. An HTTP API with an account API token, no Worker binding. 10 GB scanned a month, then $2.50/TB, at least 10 MB a query |
| R2 | Standard storage goes from $0.015 to $0.0185/GB-month: from 2027-01-01 for new subscriptions, 2027-03-15 for existing ones |

What it changes:

- **Errors**: nothing. `add-error-tracking` decision 13 says why.
- **Analytics**: Basin is "Iceberg from the start" with nothing to run. Analytics events go through the collector, which meters them and sends them to a stream. Clients never reach Basin's public HTTP endpoint: a stream takes 1 GB/s, and an unmetered flood would cost about 5,000 dollars a day in sink fees alone. The worst-case test gains the per-GB prices. A minute or more before an event can be queried is fine for trends.
- **Queries**: the SQL API's token can write R2, so it stays on the server, behind the access core. The 10 MB minimum makes a page that refreshes cost something: a million queries is about 25 dollars, so analytics pages need a query limit like every other use.
- **Open**: separating projects. Custom partitioning is on Basin's roadmap, not shipped, so until then a query for one project scans every project's events. Retention and erasing a person mean rewriting Iceberg files, which OpenHawk does from a Durable Object with `icebird` (below); DuckDB or PyIceberg against the catalog are the alternatives. Off Cloudflare, the same tables stay readable through the REST catalog.
- **Traces**: storage costs less than Workers Observability's $0.25/GB for seven days, but Basin has no OTLP intake, and finding one trace scans. The leaning above stands.

## Watching: OpenHawk

[OpenHawk](https://github.com/every-app/openhawk) (MIT) is a self-hosted PostHog alternative on nearly our stack: Effect 4, Alchemy, D1 or Postgres, Durable Objects and Basin. Its repository dates from 2026-12-28. Read 2026-12-30 at `be3a3f6` (v0.1.1): docs and parts of the source, never run.

Edgehog continues beside it. Look at OpenHawk again when a project is ready to use Edgehog, and before proposing analytics, replay, source maps or browser errors: it may be enough by then, or have code to reuse.

| | OpenHawk | Edgehog |
| --- | --- | --- |
| Shape | an app of its own, signed in through EveryApp or Cloudflare Access | a package in the host's API, admin, auth and audit log |
| Runs on | Cloudflare | any target |
| SDKs | PostHog's | Sentry's and Effect for errors, OpenFeature for flags |
| Has | analytics, replay, source maps, error issues, dashboards, MCP | flags; errors are being built |
| Lacks | flags, experiments, funnels, retention, OpenTelemetry; none found: alerts, an ingest quota, scrubbing of events | analytics and replay (Later) |

Worth reading there:

- **Events in Basin, state in SQL.** Every minute a Durable Object folds new events from Basin into people, issues and hourly totals in the database (`src/fold`, `src/server/storage/basin-fold.ts`). A model for analytics, and an answer to the missing conditional writes in `add-error-tracking` decision 13. That decision's other reasons hold: delay, limits, Cloudflare only.
- **Erasing from Iceberg** without another engine: `src/server/storage/erase-events.ts` and `event-swap.ts`. It patches `icebird` and imports its internals.
- **Grouping and source maps**: `src/server/errors`. Parts are adapted from others, so their notices in its `THIRD_PARTY_NOTICES.md` come along.
- **Basin on Alchemy**: `deploy/alchemy/lake.ts`, with tokens scoped to one bucket and a wait until a new token works.
- **Moving off PostHog gradually**: `src/server/forward` keeps a copy and passes events on.

Check when looking again: flags, alerts, a limit on ingest, and whether it can be embedded in a host's admin. Until it limits ingest, a trial needs an edge rate limit in front.

## Open question: the SQL library

Where it stands, 2026-12-13: both, as options. Drizzle stays first-class and the default. effect-orm is offered to try, in shoemaker's build (`vendor-effect-orm`), which adds what a trial needs from Drizzle's list. Either way, schemas reach databases by push (`add-schema-push`). The research behind it follows.

**Drizzle** has what these projects lean on: Effect drivers in `drizzle-orm` 1.0 for queries, adapters in Better Auth, Yielded Auth (managed tables) and Alchemy (`Drizzle.Schema`), most SQL databases, `drizzle-kit push`, and mature docs. What it can't do is define its tables as Effect Schemas; Effect Schemas are derived from its tables at best.

Researched 2026-11-25. Ran: Effect 4.1.5, Better Auth 1.7.28, `better-auth-effect` 1.0.1, `drizzle-orm` 1.0.0-rc.6, `@maple-dev/effect-orm` 0.11.0, on Postgres 18 and Miniflare's D1. Versions move fast here, so check again before acting.

**One connection for the app and Better Auth.** Better Auth's Drizzle adapter awaits promises and cannot take an Effect Drizzle client; support was [declined](https://github.com/better-auth/better-auth/issues/7234).

- Postgres: [`better-auth-effect`](https://github.com/alex-golubev/better-auth-effect-adapter) runs Better Auth on the app's `SqlClient`. With Drizzle's `effect-postgres` and with effect-orm, 60 concurrent calls stayed within a pool of 5, and a rollback undid the sign-up.
  - Auth calls go through `EffectSqlAdapter.bind`. A plain `Effect.tryPromise` escaped the transaction, and the user stayed.
  - Better Auth's `after` hooks run before the outer transaction commits.
  - Small, with one main author: pin or vendor it.
- Postgres, official packages only: one pool of `drizzle-orm/postgres` behind both a promise client and an Effect client. It shares the pool but not the transaction. Its Effect client [connects eagerly](https://github.com/drizzle-team/drizzle-orm/issues/6708) and [runs after-commit hooks early](https://github.com/drizzle-team/drizzle-orm/issues/6731).
- D1: `better-auth-effect` fails at sign-up, which opens a transaction. Keep the official adapter on the raw binding: there is no pool to share.

**[effect-orm](https://effect-orm.maple.dev)** is the candidate for queries. It runs on any `SqlClient`, column types are Schemas, rows are decoded, and errors are typed.

- Ran on D1: a conditional insert as a quota, filters, aggregates, and a `Db.batch` that rolled back whole. `Db.transaction` fails with a typed error there, before sending anything.
- Not run: Alchemy's D1 client (it has the `batch` that effect-orm looks for), bundle size, and how the types feel, since the trial code was loosely typed.
- SQLite tables cannot declare foreign keys, CHECK, AUTOINCREMENT or partial indexes ("not declared yet" in its docs, tracked by no issue; still true at 1.3.1), and effect-orm does not apply SQLite migrations. It generates drizzle-kit 1.0 folders, which Alchemy's D1 resource applies. `vendor-effect-orm` adds foreign keys and AUTOINCREMENT, which the D1 projects use (31 and 4); nothing uses the rest.
- A table is `external: true` when something else owns its DDL, so queries can be adopted without moving migrations.
- MIT, first published October 2026, two main authors; its known users, Maple and Hazel, are its own company's. 1.0.0 has shipped: npm's `latest` was 1.3.1 on 2026-12-13.

How it lands:

- effect-orm is tried in bim-as-code first: it has plain SQL on D1 and SQL migrations, so external tables change only queries. Start with one read-mostly store, its tests ported and the Worker's size before and after recorded (`vendor-effect-orm`). Judge it on how its types feel next to Drizzle's, its size, and what it still lacks from Drizzle's list.
- The React and Postgres projects stay on Drizzle, and move to push (`add-schema-push`).
- Products here stay on plain `SqlClient`, so no host has to take an ORM. `Db.batch` and our `AtomicWrites` do the same job.

Others looked at: `effect-qb` (one main author, requires `effect <4.1`), TypeSQL (SQL strings; repo from October 2026, already v9), `effect-linq` (one day of commits, Postgres only), `@effect/sql-drizzle` (Effect 3 only).

## Out of scope

Admin pages generated from a Drizzle schema, native Edgehog SDKs, PostHog local evaluation (it needs a second, secret key and exposes rules), native crash dumps, account migrations between auth libraries (each project writes its own, by the changeset's steps), and running a product without a host project.

## Held by every change

- Useful in a real project at the end of each change.
- Before a change starts, its design is revised with what the last one taught.
- Nothing can cost without limit. Whatever a stranger, a loop or a schedule can trigger has a finite default limit, is refused before it costs storage, fails closed, never feeds itself, retries a finite number of times, and shows when it stopped. Each Edgehog change extends the test that computes the worst case, and raising the amount is a decision. A change that needs something always on says what it costs when idle.
- Sentry, Relay and Maple are read for behavior and never copied (all FSL). Maple's own MIT packages (`packages/effect-sdk`, `browser`, `vite`, `alchemy-maple`, each with its own `LICENSE`), PostHog outside `ee/`, OpenFeature and Alchemy's examples may be reused with a notice in `THIRD_PARTY_NOTICES`.
- `EventLog` is not the base for telemetry, audit or claims. It is the first choice for a native SDK's offline queue, and for drafts, comments and labels if the tracker works offline.
- Agent tooling stays project-local, and no secret is written to a file.
