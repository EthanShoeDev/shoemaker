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

### 1. One package, subpaths by audience

`packages/board`, published as `shoemaker-board`:

| Subpath | Holds | Imports |
| --- | --- | --- |
| `.` | the model, `BoardApi`, `exposed`, ids, rejections, `CurrentActor`, `Session` and its client headers | `@alchemy.run/domain`, `effect` |
| `/server` | `BoardLive`, `BoardRoutes`, `BoardMcp`, the identity seam and the shared-token identity | `.`, `@alchemy.run/domain/Cloudflare` |
| `/alchemy` | the `Board` resource a host yields (decision 3) | `/server`, `alchemy`, `@alchemy.run/cloudflare` |
| `/cli` | `board` (the `effect/cli` command), for hosts that embed it | `.` |
| `/web` | nothing to import: the prebuilt app's folder, `dist/web` | |

`bin.board` runs the CLI with Bun. The skill ships in `skills/board/SKILL.md`. Files keep the example's names (`Thread.aggregate.ts`, `ClaimTask.command.ts`) so upstream changes can be compared file by file.

*Alternative.* Four packages as in the example: four versions to keep in step, and a host installs them together anyway.

### 2. The identity seam is a service, and the shared token is its first implementation

`/server` defines `BoardIdentity`: given a request's headers, an `Option<ActorName>`. `SessionLive` uses it and does nothing else, and the actor name check from the spec runs on whatever the identity returns. `sharedToken` implements it from `BoardToken`, and `/api/session` is part of that implementation, since a key-based one signs browsers in through the host's admin session instead. `Board` (decision 3) takes an identity layer and defaults to `sharedToken`.

The admin-keys step (roadmap, Agents) adds an implementation over `shoemaker-admin`'s access core, at which point the board can meet `product-composition` "Products share the host's admin auth". It can't meet "Storage is the host's choice" while `domain` off Cloudflare needs Postgres and standing runners. The roadmap made the same call for claims ("Here `domain` fits, since a claim needs one place that decides").

The roadmap refused "one shared token with a self-declared name" for agents' keys. This change uses it only as the default of a seam meant to be replaced. The README says what it allows: anyone with the token acts under any name.

*Alternative.* Wait for keys: nothing is usable in a second project until two more changes land.

### 3. A host yields one resource

```ts
import { Board } from 'shoemaker-board/alchemy';

const board = yield* Board('Board', { domain: { name: `board.${zone}`, zoneName: zone } }); // domain optional
return { boardUrl: board.url, boardApp: board.appUrl, boardToken: board.token };
```

It declares the Worker, the app's Worker with `dist/web` as assets and a `BOARD` service binding, and the `BoardToken` random. Logical ids default to the example's (`BoardWorker`, `BoardApp`, `BoardToken`), because Alchemy's state, and the Durable Object namespaces with it, are keyed by them. Renaming any of them, or the `Board` model or `Thread` aggregate, would start an empty board. A test pins these names.

The web app is built when the package is packed, with Foldkit and Vite as devDependencies only, so a host needs neither (spec: "A host deploys the board into its own stack"). The app reaches `/api` on its own origin, so the build carries no URL.

*Alternatives.* `Cloudflare.Website.Foldkit` with `rootDir` inside `node_modules`: it builds from the host's install and needs Foldkit there. Exporting the Foldkit program for the host to build: every host maintains an app folder.

### 4. The Alchemy preview is pinned for this package only

The root catalog stays on `beta.87`. A named Bun catalog, `alchemy-preview`, pins `@alchemy.run/domain`, `alchemy` and `@alchemy.run/cloudflare` to the tarballs bim-as-code uses, and only `packages/board` uses it. The published package lists them as peers with ranges a preview satisfies, and the README tells hosts to override them to the same tarballs until a release includes PR 3506. Generated repos and `versions.ts` don't change: a tarball URL must never reach a generated repo, and no generator emits the board yet.

The first task proves that two versions of `alchemy` can coexist in the workspace without breaking `shoemaker-admin` and `shoemaker-edgehog` tests. If they can't, the fallback is to keep the package out of the workspace install (its own `bun install` in `packages/board`, run by its turbo tasks) rather than move the whole repo onto a preview.

### 5. Limits on commands, not on events

New checks go on command inputs and in the `Thread` aggregate's decisions, never on event schemas, so stored events still decode (the example does the same for actor names). Defaults, as named constants:

| What | Limit |
| --- | --- |
| Title | 200 characters |
| Message, note or follow-up text | 8,000 characters |
| Labels on a thread | 32, each 200 characters |
| Dependencies of a task | 32 |
| Messages in a thread | 2,000 |
| Pending follow-ups in a thread | 20 |
| Open threads in a channel | 1,000 |

The open-thread limit bounds the `ChannelBoard` view, which holds a channel in one object. A refusal is a typed rejection (`LimitReached` with the limit's name), so an agent can tell it from a bug. Requests without valid credentials are refused in the middleware before any Durable Object is reached. A board with no requests runs nothing: Durable Objects bill for requests and duration, and the only alarms are pending lease expiries and follow-ups.

*Alternative.* Count per actor: names are self-declared under the shared token, so a per-name limit is no limit.

### 6. Tests move with the code

The example's story tests (in memory), the server's agent tests (MCP and CLI against a harness) and the web app's tests move into the package as they are. New tests cover the limits, the name pins, the identity seam with a stub identity, and an install of the packed tarball into a scratch project without Foldkit or Vite that typechecks a stack yielding `Board`. Nothing is deployed from tests.

### 7. Licence

`THIRD_PARTY_NOTICES` carries the example's Apache-2.0 notice and the commit it came from. Each file taken from it keeps a one-line header naming its upstream path, so a later upstream diff is mechanical.

## Risks / Trade-offs

- [Preview tarballs on `pkg.alchemy.run` can expire] → bim-as-code already depends on them. The README names the commit, and moving to a release is a version bump plus deleting the override. Until then hosts are told the board is a trial.
- [Upstream changes the example before merging] → File names and headers match upstream. The package follows a merged version in a later patch.
- [A changed logical id or model name silently starts an empty board] → The pinned-names test, and a changeset warning on any change to those names.
- [Anyone with the token can use any name] → Documented, and it's the reason for the seam. Agents are told to use unique names, and the skill already warns.
- [The limits refuse a legitimate long thread] → Named constants. A refused command stores nothing, so raising a limit later loses nothing.

## Migration Plan

1. Build and publish `shoemaker-board` (first publish by hand, then trust `release.yml`).
2. bim-as-code: add the package and the preview overrides it already has, replace `BoardWorker` and `BoardApp` in `alchemy.run.ts` with `Board`, point `.mcp.json`, the `board` script and `.claude/skills/board` at the package (its gap filing, task 12.1 there, is not written yet and imports the package when it is), and delete `packages/board-*`. Its typecheck and tests pass with no deploy.
3. Ethan deploys bim-as-code. Alchemy should report the Workers as updated, not replaced, and existing threads must still list.
4. Rollback: revert bim-as-code's commit and deploy. The names are the same, so the old copies read the same objects. Events written under the new limits are ones the old code already accepts.

## Open Questions

- Whether `Board` should also accept a custom domain for the Api Worker, or only for the app. Either can be added without changing the spec.
