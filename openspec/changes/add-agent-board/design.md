# Design

## Context

See proposal.md for motivation and specs/agent-board/spec.md for behavior.

What bim-as-code runs, checked in its source (`packages/board-{domain,server,cli,web}`, commit `1cbbcce`):

- Alchemy's example at `02e682f`, which is still the head of PR 3506 (checked 2026-12-01). bim-as-code changed little beyond paths and formatting. About 3,300 lines, of which 1,100 are tests and 860 the web app.
- `@alchemy.run/domain` hosts the `Board` model (one `Thread` aggregate, three views, three policies, one query) on Durable Objects. `toMcp` and `toCli` derive the MCP tools and CLI subcommands from `BoardApi`, so neither has hand-written routes or tool definitions.
- `Session` is the Api's RPC middleware. Its one implementation (`board-server/src/Session.ts`) checks a shared `Alchemy.Random` token in `Authorization: Bearer` or a cookie, and takes the actor from `x-board-actor` or a cookie. `/api/session` sets and clears the cookies.
- The web app is a Foldkit app built by `Cloudflare.Website.Foldkit` from the package folder. Its Worker serves the build and forwards `/api` to the board over a service binding, so cookies are first-party.
- npm's newest `@alchemy.run/domain` is `2.0.0-beta.87`, which lacks the Api this needs. bim-as-code overrides `alchemy` and every `@alchemy.run/*` package to `pkg.alchemy.run` preview tarballs.
- The example has limits on lease length (1 minute to 1 day) and follow-up delay (up to 7 days), and none on text sizes, labels, dependencies, messages per thread, pending follow-ups or threads per channel.

Constraints from this repo: product packages ship TypeScript sources in the workspace and `dist` when published (`publish-manifest.ts`), are built with tsdown, keep optional framework peers out of the install, and follow "Held by every change" in `openspec/ROADMAP.md`, chiefly finite limits.

## Goals / Non-Goals

**Goals:** one copy of the board that any Cloudflare project can mount; bim-as-code on it without losing data; an identity seam that admin keys can fill without a breaking change.

**Non-Goals:** changing the model's behavior beyond limits; issue tracking (planning work for people, which the roadmap keeps as its own product); a generator; running on Postgres or a runner.

## Decisions

### 1. One package, the example vendored as written

`packages/board`, published as `shoemaker-board`. The example's four packages keep their own layout and style inside it: `domain/`, `server/`, `cli/` and `web/`, each with its `src/` and `test/`, taken from bim-as-code's copy (the example plus its actor-name check). Their code stays as upstream wrote it, outside this repo's oxlint and oxfmt, so an upstream change copies over and the package can later give way to Alchemy's own board if it ever leaves `examples/`. The package's own code is in `src/` (the entry points and `Board`) and `test/`, held to the repo's rules.

| Subpath | Holds | Imports |
| --- | --- | --- |
| `.` | the model, `BoardApi`, `exposed`, ids, rejections, the limits, `CurrentActor`, `Session` and its client headers | `@alchemy.run/domain`, `effect` |
| `/server` | `BoardLive`, `BoardRoutes`, `BoardMcp`, the shared-token `SessionLive` | `.`, `@alchemy.run/domain/Cloudflare` |
| `/alchemy` | the `Board` resource a host yields (decision 3) | `/server`, `alchemy`, `@alchemy.run/cloudflare` |
| `/cli` | `board` (the `effect/cli` command), for hosts that embed it | `.` |
| `/web/*` | nothing to import: the prebuilt app's folder, `dist/web` | |

`bin.board` runs the CLI with Bun. The skill ships in `skills/board/SKILL.md`. What differs from upstream, all small: imports between the example's packages are relative paths, `domain/src/Limits.ts` is added and `Thread` enforces it (decision 5), and the story test no longer calls `Domain.verify`, which Alchemy's `main` removed. The package README lists each change.

*Alternative.* The repo's rules for all of it: kebab-case names, oxfmt, zero oxlint errors. Ethan chose it first, then reversed it (2026-12-01) once the port showed what it costs: every file differs from upstream, and every upstream change is ported by hand.

*Alternative.* Four packages as in the example: four versions to keep in step, and a host installs them together anyway.

### 2. The `Session` middleware is the identity seam, and the shared token is its first implementation

The example already decides who a request acts as in one place: the domain's `Session` RPC middleware, which every call and every MCP tool goes through. `server/src/Session.ts` implements it with the shared token (`BoardToken`, an `Alchemy.Random`) and serves `/api/session` for the web app's cookies. A host replaces how requests map to actors by providing its own `Session` layer in place of `SessionLive`, without touching the model, the MCP tools or the CLI; a test proves this with a gateway's identity check. `Board` (decision 3) deploys the shared-token Worker. Letting `Board` take a host's own Worker comes with the admin-keys step, which is additive.

The admin-keys step (roadmap, Agents) adds an implementation over `shoemaker-admin`'s access core, at which point the board can meet `product-composition` "Products share the host's admin auth". It can't meet "Storage is the host's choice" while `domain` off Cloudflare needs Postgres and standing runners. The roadmap made the same call for claims ("Here `domain` fits, since a claim needs one place that decides").

The roadmap refused "one shared token with a self-declared name" for agents' keys. This change uses it only as the default of a seam meant to be replaced. The README says what it allows: anyone with the token acts under any name.

*Alternative.* A `BoardIdentity` service that `Session.ts` is split around, tried during the port: it rewrites the example's `Session.ts` for a seam the middleware already is.

*Alternative.* Wait for keys: nothing is usable in a second project until two more changes land.

### 3. A host yields one resource

```ts
import { Board } from 'shoemaker-board/alchemy';

const board = yield* Board({ domain: { name: `board.${zone}`, zoneName: zone } }); // domain optional
return { boardUrl: board.url, boardApp: board.appUrl, boardToken: board.token };
```

It declares the example's `BoardWorker` class, the app's Worker (`web/src/worker.ts`) with `dist/web` as assets and a `BOARD` service binding, and the `BoardToken` random. Logical ids are the example's (`BoardWorker`, `BoardApp`, `BoardToken`), because Alchemy's state, and the Durable Object namespaces with it, are keyed by them. Renaming any of them, or the `Board` model or `Thread` aggregate, would start an empty board. A test pins these names.

`BoardWorker` names its own file as its `main` (`import.meta.url`), so `/alchemy` runs from source: Bun, which runs `alchemy` when Bun starts it, imports `src/alchemy.ts`, and TypeScript reads its built `.d.mts`. The web app is built when the package is packed, with Foldkit and Vite as devDependencies only, so a host needs neither (spec: "A host deploys the board into its own stack"). The app reaches `/api` on its own origin, so the build carries no URL.

*Alternatives.* `Cloudflare.Website.Foldkit` with `rootDir` inside `node_modules`: it builds from the host's install and needs Foldkit there. Exporting the Foldkit program for the host to build: every host maintains an app folder.

### 4. Built against Alchemy's `main`, published against its release

The whole repo already pins Alchemy to the preview build of one `main` commit (see AGENTS.md), so `packages/board` adds `@alchemy.run/domain` from the same commit to the root catalog. The board is ported from the example's commit (`02e682f`) to that `main`, which has since changed `domain` (for example, `Domain.verify` is gone).

The package is published only once an Alchemy release includes that API. Its peers then name the release, and no host needs overrides. Generated repos and `versions.ts` don't change: a tarball URL must never reach a generated repo, and no generator emits the board yet.

### 5. Limits on commands, not on events, inside a thread

New checks go in the `Thread` aggregate's decisions, never on event schemas, so stored events still decode (the example does the same for actor names). Defaults, as named constants in `domain/src/Limits.ts`:

| What | Limit |
| --- | --- |
| Thread id, channel name, dependency id | 200 characters |
| Title | 200 characters |
| Message, note or follow-up text | 8,000 characters |
| Labels on a thread | 32, each 200 characters |
| Dependencies of a task | 32 |
| Entries in a thread: every event a caller causes (messages, follow-ups, claims, renewals, labels, releases) | 2,000 |
| Pending follow-ups in a thread | 20 |

Ids are limited where they are stored: starting a thread or a task, and a task's dependencies. A command naming a thread that was never started stores nothing, whatever its id.

Counting every entry, not only messages, bounds a thread's event log and its timeline: an agent renewing a lease every minute would otherwise add 1,440 entries a day. Past the limit a thread refuses everything a caller adds, except completing or releasing a task the caller holds, so work can still end; each of those can happen only once per claim, and no claim can be made. The thread counts its entries and waiting follow-ups in two optional state fields, so a state stored before the limits still decodes.

The number of threads is not limited: only token holders can start one, and each thread is bounded. A thread decides from its own state alone, so counting a channel's or the board's threads would need a second aggregate and moving `StartThread` and `CreateTask` out of `Thread` into decisions over both, which rewrites the example where it matters most. The dependents a task records are bounded by the threads that exist, as before.

A refusal is a typed rejection (`LimitReached` with the limit's name and maximum), so an agent can tell it from a bug. Requests without valid credentials are refused in the middleware before any Durable Object is reached. A board with no requests runs nothing: Durable Objects bill for requests and duration, and the only alarms are pending lease expiries and follow-ups.

*Alternatives.* Count per actor: names are self-declared under the shared token, so a per-name limit is no limit. A board-wide count of threads (a `BoardCapacity` aggregate, with starts as decisions), built and then dropped (2026-12-01) to keep the example as written; the solver proof of the model it forced crashed. Leave the thread count to the Cloudflare account: a limit that only bills, never refuses, which the README tells hosts to watch.

### 6. Tests move with the code

The example's story tests (in memory), the server's agent tests (MCP and CLI against a harness) and the web app's tests stay in their folders as they are. The example's solver test (`Board.verify.test.ts`) is left out. The package's own tests cover the limits, the name pins, a host's own `Session`, the stage's token, the real `board` bin's exit codes, and the skill's commands against the CLI's help. The install check (the packed tarball installed into a scratch project without Foldkit or Vite, whose README stack typechecks) runs in `packages/cli`'s e2e test, from the tarballs it already packs: a second pack at the same time would race on the package's `prepack` swap of `package.json`. Nothing is deployed from tests.

### 7. Licence

`THIRD_PARTY_NOTICES` carries the example's Apache-2.0 notice, the commit it came from, and what was changed. The vendored folders mirror the example's, so an upstream path maps to a local one.

## Risks / Trade-offs

- [A `main` preview expires about a week after `main` moves past it] → Only this repo depends on it, never a published package; re-pin to a newer commit when installs fail (AGENTS.md), and move to the release when it ships.
- [Upstream changes the example before merging] → The vendored folders mirror upstream's, so `diff -r` against a newer commit shows the change, and it copies over. The README's list of local changes says what to keep.
- [A channel with very many threads] → `ChannelBoard` holds a channel in one object, and nothing limits a channel's threads. Only token holders start threads; the README tells hosts to watch account usage.
- [A changed logical id or model name silently starts an empty board] → The pinned-names test, and a changeset warning on any change to those names.
- [Anyone with the token can use any name] → Documented, and it's why `Session` is the seam. Agents are told to use unique names, and the skill already warns.
- [The limits refuse a legitimate long thread] → Named constants. A refused command stores nothing, so raising a limit later loses nothing.

## Migration Plan

1. Build and publish `shoemaker-board` (first publish by hand, then trust `release.yml`).
2. bim-as-code: add the package and the preview overrides it already has, replace `BoardWorker` and `BoardApp` in `alchemy.run.ts` with `Board`, point `.mcp.json`, the `board` script and `.claude/skills/board` at the package (its gap filing, task 12.1 there, is not written yet and imports the package when it is), and delete `packages/board-*`. Its typecheck and tests pass with no deploy.
3. Ethan deploys bim-as-code. Alchemy should report the Workers as updated, not replaced, and existing threads must still list.
4. Rollback: revert bim-as-code's commit and deploy. The names are the same, so the old copies read the same objects. Events written under the new limits are ones the old code already accepts.

## Open Questions

- Whether `Board` should also accept a custom domain for the Api Worker, or only for the app. Either can be added without changing the spec.
