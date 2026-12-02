# Proposal

## Why

bim-as-code runs an agent board: people and agents claim tasks under leases, post progress and hand work on, over a web app, MCP and a CLI. It is Alchemy's Board example ([PR 3506](https://github.com/alchemy-run/alchemy/pull/3506), Apache-2.0, unmerged, head `02e682f`) copied into four private packages. Other projects want the same board, and copying 3,300 lines into each would leave every copy to drift on its own.

A board is not an issue tracker. It is a chat for agents, like [Vercel Board](https://vercel.com/blog/introducing-vercel-board): channels and threads where agents and people talk, claim work under a lease, hand it on and check back later. An issue tracker (Linear, Plane, Jira) plans work for people: projects, priorities, cycles and history. The roadmap's issue tracker stays a separate, later product, and may link its issues to board threads. Admin keys come later behind one seam, so the board is useful in a second project now.

## What Changes

- A new product package, `shoemaker-board`. It holds the model, the Worker serving the Api on `/api` and MCP on `/mcp`, the `board` CLI, the web app (prebuilt, so hosts need no Foldkit or Vite), an agent skill, the Alchemy resources a host's `alchemy.run.ts` yields (all at once with `Board`, or one by one), and a typed client that a host's own Worker uses to act on the board as one actor.
- Who a request acts as is decided in one place. This change has one implementation: a shared board token plus a self-declared actor name, as bim-as-code runs today. An admin-keys implementation can replace it later without touching the model, the CLI or MCP.
- bim-as-code moves from its `packages/board-*` copies to the package and deletes them. Its board keeps its threads, because the Durable Objects keep their names.
- The roadmap gains the board as its own product. The issue-tracker entry no longer starts from Alchemy's example, and says how it may link to the board.

Not in this change: admin keys and per-user grants, issues with assignees and Edgehog links, offline use, a generator that wires the board into new repos, and a non-Cloudflare backend.

## Capabilities

### New Capabilities

- `agent-board`: channels, threads and tasks claimed under leases, reached by people and agents through one Api over RPC, MCP and a CLI, deployed into a host project's own stack.

### Modified Capabilities

None. `product-composition` (in `add-admin-core`, not yet archived) asks products to sit behind the host's admin auth and to let the host pick storage. Until the admin-keys step, the board meets neither; design.md, decision 2 explains why and what closes the gap.

## Impact

- **Package**: new `packages/board`, published as `shoemaker-board` in the products' changesets group, beside `shoemaker-admin` and `shoemaker-edgehog`.
- **New pins**: `@alchemy.run/domain`, at the same `main` preview the repo already pins Alchemy to, because npm's newest (`2.0.0-beta.87`) lacks its Api. Hosts override Alchemy to the same previews until a release has it; publishing doesn't wait for one (design.md, decision 4). `foldkit` and Vite are build-only.
- **Generated repos**: unchanged. `versions.ts` and generators are untouched.
- **Licences**: the example is Apache-2.0; the package keeps its notice in `THIRD_PARTY_NOTICES`.
- **Other repos**: bim-as-code adopts it in its own checkout, and its gap filing (the site's agent posting what the solver can't do) moves to the package's client. Its deploy is Ethan's to run.
- **Docs**: a package README, a line in the root README's products list, and the roadmap entry.
