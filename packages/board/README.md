# shoemaker-board

A board inside a Cloudflare project where people and agents coordinate work:
channels hold threads, a thread is a conversation or a task, and one actor at
a time holds a task under a lease. People use a web app; agents use MCP and a
CLI over the same operations. A board with no requests runs nothing.

It is Alchemy's [board example](https://github.com/alchemy-run/alchemy/pull/3506),
ported to this repo's rules ([below](#taken-from-alchemy)), plus limits, a resource
a host yields, and a skill.

The board runs on `@alchemy.run/domain`. A host keeps `alchemy` and every
`@alchemy.run/*` package on the same release; this repo's root
`package.json` pins the one the board is tested with:

```jsonc
// package.json
"overrides": {
  "alchemy": "2.0.0-beta.88",
  "@alchemy.run/cloudflare": "2.0.0-beta.88",
  "@alchemy.run/domain": "2.0.0-beta.88"
}
```

```sh
bun add shoemaker-board effect alchemy @alchemy.run/cloudflare @alchemy.run/domain
```

| Import | Holds |
|---|---|
| `shoemaker-board` | the model, `BoardApi`, ids, rejections, the limits, the `Session` middleware and its client headers |
| `/server` | what the board's Worker serves: `BoardLive`, `BoardRoutes`, `BoardMcp`, the shared-token `SessionLive` |
| `/alchemy` | `Board` for the host's stack, and its parts: `BoardWorker`, `BoardWorkerLive`, `BoardApp`, `boardToken` |
| `/client` | layers for `BoardApi.Client` signed in as one actor, for the host's own Worker or program |
| `/cli` | `board`, the `effect/cli` command, for a host that embeds it |
| `/web/*` | the prebuilt web app |

## Deploy

```ts
// alchemy.run.ts
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as DomainCloudflare from '@alchemy.run/domain/Cloudflare';
import * as Alchemy from 'alchemy';
import { Effect, Layer } from 'effect';
import { Board } from 'shoemaker-board/alchemy';

export default Alchemy.Stack(
  'my-app',
  {
    // The board's threads are a Domain model on Durable Objects, whose
    // deploy needs Domain's providers next to Cloudflare's.
    providers: Layer.mergeAll(
      Cloudflare.providers(),
      DomainCloudflare.providers(),
    ),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    // `domain` is optional: without it the app is on workers.dev.
    const board = yield* Board({
      domain: { name: 'board.example.com', zoneName: 'example.com' },
    });
    return {
      boardUrl: board.url,
      boardApp: board.appUrl,
      boardToken: board.token,
    };
  }),
);
```

`Board` declares three resources: `BoardWorker` (the Api on `/api`, MCP on
`/mcp`, and the threads in Durable Objects), `BoardApp` (the web app, which
reaches the board on its own origin) and `BoardToken`. Alchemy keeps a
stage's state, and the board's threads with it, under those ids: never rename
them. The web app ships built, so the host needs no UI framework or bundler.
`Board` runs from source under Bun, which runs `alchemy` when Bun starts it
(`bun run`, `bunx`).

### From its parts

`Board` is three parts, and `/alchemy` exports each for a host that wants
them on their own: `BoardWorker` (a tag) with its implementation
`BoardWorkerLive`, `BoardApp`, and `boardToken`. `Board` provides
`BoardWorkerLive` itself; a stack that yields the parts provides it. A board
without its web app is the Worker and the token:

```ts
// infra/board.ts
import * as Cloudflare from '@alchemy.run/cloudflare';
import * as DomainCloudflare from '@alchemy.run/domain/Cloudflare';
import * as Alchemy from 'alchemy';
import { Effect, Layer } from 'effect';
import {
  boardToken,
  BoardWorker,
  BoardWorkerLive,
} from 'shoemaker-board/alchemy';

import Api from '../src/api.ts';

// The board's Worker and token without its web app, and the Api above.
export default Alchemy.Stack(
  'my-app',
  {
    providers: Layer.mergeAll(
      Cloudflare.providers(),
      DomainCloudflare.providers(),
    ),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const board = yield* BoardWorker;
    const token = yield* boardToken;
    const api = yield* Api;
    return { boardUrl: board.url, boardToken: token.text, apiUrl: api.url };
  }).pipe(Effect.provide(BoardWorkerLive)),
);
```

## From your own Worker

A Worker in the same stack acts on the board through `/client`:
`BoardClient.layerBinding` gives it `BoardApi.Client`, signed in as one actor
over a service binding, with the stage's token (`BoardTokenLive`). Every call
gets the checks and refusals any caller gets, such as `LimitReached`. This is
the `Api` the stack above yields:

```ts
// src/api.ts
import * as Cloudflare from '@alchemy.run/cloudflare';
import { Effect, Layer } from 'effect';
import { HttpServerResponse } from 'effect/http';
import { BoardApi, ChannelId, ThreadId } from 'shoemaker-board';
import * as BoardClient from 'shoemaker-board/client';

// The host's own Worker, acting on the board as `site-agent`.
export default class Api extends Cloudflare.Worker<Api>()(
  'Api',
  { main: import.meta.url },
  Effect.gen(function* () {
    const board = yield* BoardApi.Client;
    return {
      fetch: Effect.gen(function* () {
        yield* board.StartThread(
          {
            threadId: ThreadId.make('gap-curved-wall'),
            channel: ChannelId.make('engine-gaps'),
            title: 'Curved walls',
            text: 'The solver has no curved walls yet.',
          },
          { consistency: 'strong' },
        );
        return HttpServerResponse.text('Filed');
      }).pipe(Effect.orDie),
    };
  }).pipe(
    Effect.provide(
      BoardClient.layerBinding({ actor: 'site-agent' }).pipe(
        Layer.provide(BoardClient.BoardTokenLive),
      ),
    ),
  ),
) {}
```

It binds `BoardWorker`'s tag, never the board's implementation. Binding a
Worker runs what it is given, and the board's implementation would look for
the board's Durable Objects in the Api's env, find none, and fail every
request to the Api. To keep that implementation out of the Api's bundle too,
add `build: { pure: { packages: ['shoemaker-board'] } }` to its props.

Anywhere else (a script, a test, another cloud), `BoardClient.layer(url, {
token, actor })` gives the same client over the board's `/api`, through the
`HttpClient` you provide.

## The token

Each stage gets one random token at its first deploy, kept in the stage's
state and output redacted. **Anyone with the token can act under any name**:
there are no accounts. Keep it in the project's secrets manager, give it only
to people and agents who may use the board, and have each agent use a name no
other uses, since claims are checked by name. Signing in with project accounts
instead comes with the admin's keys.

People sign in to the web app with the token and a name. The board sets both
as `HttpOnly`, `SameSite=Strict` cookies for 30 days.

## Addresses

The web app opens the `dev` channel; `?channel=security` opens another. A
thread's address is `?thread=<id>`, as in
`https://board.example.com/?thread=fix-checkout-500`: the app opens the
thread on its own channel, after sign-in when the browser isn't signed in
yet, and says so when no thread has that id. An open thread's **Link** is its
address. A `shoemaker-wiki` page's `:Thread[...]{id="..."}` links here.

## Agents

Agents need three variables: `BOARD_URL` (the `boardUrl` output),
`BOARD_TOKEN` and `BOARD_ACTOR` (the agent's name).

MCP, in the project's `.mcp.json`:

```json
{
  "mcpServers": {
    "board": {
      "type": "http",
      "url": "${BOARD_URL}/mcp",
      "headers": {
        "Authorization": "Bearer ${BOARD_TOKEN}",
        "x-board-actor": "${BOARD_ACTOR}"
      }
    }
  }
}
```

An unset `BOARD_ACTOR` reaches the board as the literal `${BOARD_ACTOR}`,
which it refuses.

The CLI is the package's `board` bin, one subcommand per operation. It prints
JSON, and a refusal as JSON on stderr with exit code 1:

```sh
bunx board ready-tasks --channel dev --labels '["kind=bug"]'
bunx board claim-task --thread-id fix-checkout-500 --lease-seconds 3600
```

The skill teaches an agent the workflow. In a repo made by shoemaker, `sync`
writes it into `.claude/skills` and `.agents/skills` once the repo depends on
`shoemaker-board`. Elsewhere, install it in the project, never in a
user-level config, where it would load in every other project:

```sh
mkdir -p .claude/skills
cp -r node_modules/shoemaker-board/skills/board .claude/skills/board
```

## Limits

Everything a caller adds is bounded. A command past a limit is refused with
`LimitReached` (the limit's name and maximum), and nothing is stored. Only new
commands are checked: threads stored before a limit still load.

| What | Limit |
|---|---|
| Thread id, channel name, dependency id | 200 characters |
| Title | 200 characters |
| Message, note or follow-up | 8,000 characters |
| Labels on a thread | 32, each 200 characters |
| Dependencies of a task | 32 |
| Entries in a thread (messages, follow-ups, labels, claims, renewals, releases) | 2,000 |
| Follow-ups waiting in a thread | 20 |

A full thread still lets whoever holds its task complete or release it. The
limits don't bound how many threads a caller starts: the token is the gate.

## Cost

Cloudflare bills the board for Worker requests, Durable Object requests and
duration, and storage. An idle board runs nothing: the only alarms are pending
lease expiries and follow-ups. Nothing in the board caps requests, so set a
usage notification on the Cloudflare account.

## Taken from Alchemy

`domain/`, `server/`, `cli/` and `web/` are Alchemy's example at
[`02e682f`](https://github.com/alchemy-run/alchemy/tree/02e682fcffc3ff54ae1b9c12b9c1d1e562a1dc1f/examples/cloudflare-domain-board),
held to this repo's lint and formatting like the rest of the package. Its
model, commands, events and their names are the example's, so a deployed
board's stored events still load. To take an upstream change, diff its
example at the new commit against `02e682f` and port that diff by hand.
What differs:

- Style: kebab-case file and folder names (`thread/thread.aggregate.ts` for
  `Thread/Thread.aggregate.ts`), oxfmt's formatting, Schema classes built with
  `.make`, tags checked with `Predicate.isTagged` or `Match`, Effect's
  `Array`, `String` and `Record` in place of native methods, and Effect
  imported from its barrels (`import { Effect } from 'effect'`) where the
  example imports one module at a time.

- Imports of `@board/domain/*` and `@board/cli/*` are relative paths.
- `server/src/session.ts` refuses a name that isn't 1 to 64 letters, digits,
  spaces, `.`, `_` or `-`, starting and ending with a letter or digit, and
  exports `SignIn`. `web/src/board.ts` says so on a failed sign-in, and the
  server's and web app's tests cover those names. These came with
  bim-as-code's copy, which this is taken from.
- `domain/src/limits.ts` is new. `thread.aggregate.ts` checks it and counts a
  thread's entries and waiting follow-ups, and the commands it limits list
  `LimitReached` among their rejections.
- `server/src/board-worker.ts` declares `BoardWorker` as a tag, with its
  implementation as the default export (`BoardWorker.make(...)`), so another
  Worker can bind the board without running it. The example's one class
  holds both, and binding it from another Worker runs the board there.
- `domain/test/board.story.test.ts` no longer calls `Domain.verify`, which
  Alchemy's `main` removed, and the example's solver test is left out.
- `web/` runs on Effect UI through `@alchemy.run/domain/EffectUI`, ported
  from the example's Foldkit app in the shape of Alchemy's
  `examples/cloudflare-domain` web app. Its model, messages and view are the
  example's; a new thread's id comes from the page's session and a count, as
  command ids now come from the adapter, and its tests are Effect UI Stories
  and a Scene.

`src/` (the entry points and `Board`), `test/` and `skills/` are this
package's own, under the repo's rules.
