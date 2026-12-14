# Design

## Context

See proposal.md for motivation. Foldkit stopped being generated in `add-effect-ui-app` (archived 2026-12-01). What remains is a load-time error (`RetiredAppKind`, `packages/cli/src/config/load.ts`) that runs before config decoding, one entry in adopt's list of app-shaped dependencies, tests built around a Foldkit lock, and prose in the README, `AGENTS.md`, two specs, the roadmap and three open changes.

Two repos still declare a `foldkit` app, at shoemaker 0.2.7 and 0.2.10. Neither has upgraded since Effect UI shipped.

## Goals / Non-Goals

**Goals:** no Foldkit in the CLI's code, tests, live specs or planning, except where the text describes someone else's code or the past.

**Non-Goals:** porting the board's web app. It is Alchemy's example, vendored as written (`add-agent-board`), and its Foldkit stays until upstream changes or the board gets its own Effect UI app. Rewriting history in CHANGELOGs or archived changes.

## Decisions

### 1. An unknown kind is an unknown kind

`foldkit` fails config decoding as any unlisted kind does. The changeset of this change says that a repo still on Foldkit ports first, and points to the existing porting steps in the CLI's changelog. That is where the steps for a change `sync` can't make already live (AGENTS.md).

*Alternative.* Keep `RetiredAppKind` until both repos have ported. It would be the last Foldkit code in the CLI, kept for two repos whose owner already knows to port them.

### 2. Kind-change behavior stays, its examples change

Changing an app's kind is still supported, between the kinds shoemaker generates. The `starter-files` behavior keeps its text. Because a scenario can't be renamed in place, the kind-change requirement is replaced by one with the same text and a new name, whose scenarios, like the engine tests that model a kind change, use `tanstack-start` to `effect-ui`.

### 3. The project keeps a neutral name

Planning text named the project by its framework. Its framework is changing, so it becomes "the conversion project", by what it does, as this repo names private projects. Its adoption tasks wait for its port to Effect UI.

## Risks / Trade-offs

- [A repo on Foldkit upgrades without reading the changelog] → It gets a config error naming `apps.<n>.kind` and the allowed kinds, and writes nothing. The changeset names the steps.

## Migration Plan

1. The two repos port their `foldkit` apps to `effect-ui` by the changelog steps, on their pinned shoemaker.
2. They take the release with this change.
3. Rollback: revert the commit; the error comes back.
