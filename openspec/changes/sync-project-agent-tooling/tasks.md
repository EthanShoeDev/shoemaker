# Tasks

## 1. Provision Rulesync

- [x] 1.1 Pin Rulesync in `versions.ts` and provision it through the generated Bun catalog and dev dependencies. Verify the installed release accepts the three target IDs, the chosen per-target features, project scope, and the documented generation and import flags under Bun.
- [x] 1.2 Add `features.agentToolingSync` and generate the local Rulesync config and Bun scripts. Verify an agents-enabled fresh init advertises generation after install and emits the option, explicit opt-outs and existing configs retain prior behavior, and adoption preserves existing native files.
- [x] 1.3 Move the Cloudflare observability declaration into a managed region of `.rulesync/mcp.jsonc` for enabled repos and keep its existing generator path for legacy configs. Verify provider toggles preserve neighboring JSONC entries and yield valid source, initial enabling retires the old lock ownership without modifying the legacy MCP file, and disabling removes enforcement while retaining native files.

## 2. Publish and verify project tooling

- [x] 2.1 Exercise the shipped scripts with a managed fixture containing a Bun-based stdio server, a Streamable HTTP server, a harness-specific override, and a skill with a companion file. Verify native MCP keys, both skill roots, unrelated Codex settings, coexistence with OpenSpec skills, and repeatable output. Verify that default generation writes only project-local files for the three named targets.
- [x] 2.2 Add the read-only MCP ID parity check through `shoemaker check` and run it with the Rulesync drift check in `agents:check`. Verify a native-only addition, renamed or missing server, and an override that omits a shared ID all fail with the relevant path and IDs. Verify matching IDs with translated fields pass, malformed maps fail, and an empty source with absent native maps passes parity.
- [x] 2.3 Wire `agents:check` into the generated Turbo and Nx `lint:check:root` tasks. Verify local root lint and the existing CI lint workflow invoke it for enabled repos. Verify a stale MCP definition or missing active skill file fails without writes, preview makes no writes, and regeneration or a reviewed import clears drift.
- [x] 2.4 Extend doctor checks for the feature's Cloudflare declaration and for literal credential patterns in canonical and native server maps. Verify findings name missing generated defaults or suspicious fields as applicable, omit credential values, and accept runtime variable references.

## 3. Adoption and authoring

- [x] 3.1 Document project-local authoring, preview, root lint parity, and removals in the README and update generated AGENTS.md. Verify the generated instructions include source paths, commands, and the import workflow.
- [x] 3.2 Add a patch changeset with numbered adoption steps. Rehearse the documented import from a repo with distinct MCP declarations in all three native files and distinct skills in both roots. Verify each import can be reviewed independently, same-name differences are visible before merging, and the prior native files remain available until generation is explicitly run.

## 4. Integration verification

- [x] 4.1 Exercise the install, generation, and read-only checks with the packed Shoemaker CLI in the generator e2e suite. Verify the fixture's output passes normal project checks, `agents:check`, and `shoemaker sync --check` after generation.
- [x] 4.2 Run `bunx turbo run lint:check` for the affected CLI package and `bunx turbo run test` before a PR. Verify using fixtures without connecting to MCP services or running infrastructure operations.
