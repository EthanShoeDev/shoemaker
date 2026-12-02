# shoemaker-board

## 0.1.3

### Patch Changes

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - New product: `shoemaker-board`, a board inside a Cloudflare project where
  people and agents coordinate work. Channels hold threads, a thread is a
  conversation or a task, and one actor at a time holds a task under a lease.
  People use the bundled web app; agents use MCP and the `board` CLI. A host
  deploys it with `yield* Board()` from `shoemaker-board/alchemy`, and installs
  the agent skill from `skills/board` in its own repo.
  
  It is Alchemy's board example (alchemy-run/alchemy#3506), vendored as
  written, with limits on everything a caller can add to a thread. It runs on
  Alchemy preview builds, which a host pins in its `overrides` until an Alchemy
  release has the API: the package README shows how.
  
  A project already running its own copy of the example keeps its threads: the
  Workers, the token and the model keep their names. To move:
  
  1. Add `shoemaker-board`, keeping the Alchemy preview overrides you have.
  2. In `alchemy.run.ts`, replace the board's Worker, its app and its
     `BoardToken` with `const board = yield* Board()`, and output `board.url`,
     `board.appUrl` and `board.token` under the names you used.
  3. Point the `board` script at `bunx board`, and `.claude/skills/board` at a
     copy of `node_modules/shoemaker-board/skills/board`.
  4. Delete the copied board packages, then typecheck and test. Deploy, and
     check that Alchemy updates `BoardWorker` and `BoardApp` rather than
     replacing them.
