# Design

## Vendored, not fetched at sync

Kit's site serves only the current text of each file, with no versions. Fetching at sync time would make `sync` need the network and break a repo pinned to text the site no longer serves. So the text is vendored into the CLI, in a generated module, the way the OpenSpec skills are. `update:agent-skills` fetches `skills.json`, downloads each listed file, and refuses any whose SHA-256 differs from the index. The weekly update PR runs it, so a change to Kit's text arrives as a reviewed diff.

Kit's site states no license for these files (his GitHub repo is MIT, and holds an older `effect` skill only). The module records each file's URL and hash.

## Catalog

`generators/skills/catalog.ts` lists every skill: its name, its source (`kit` or `board`), the skill folders it goes to, and whether it is on by default (`always`, or `dependency: 'shoemaker-board'`). `swarm` is not in it: it needs Kit's Code Mode harness.

`skills` in `shoemaker.config.ts` is one record of booleans, so turning a skill off and turning an optional one on are the same shape. Names are checked against the catalog.

## Which repos

The generator context gains `installed`, the dependency names sync already reads from the repo's manifests and catalog. A dependency condition is checked against it. Skills need `features.agents`, as AGENTS.md does.

## Pruning

`sync` leaves files it no longer generates on disk. Inside the skill folders that is wrong: a skill turned off or dropped upstream would keep loading. `makePlan` takes `prune` globs; an orphan matching one whose content still matches its lock fingerprint is removed, as an untouched file of an app's old kind is today. The globs are the skill folders, and only files shoemaker's lock tracks are candidates, so a repo's own skills are never touched.

The repo's formatter and linters ignore both skill folders whole once sync writes a skill: the text is vendored, and Rulesync's output beside it is generated too.

## Doctor

With a config, doctor already plans a sync. A skill file the plan holds as a conflict (edited since sync wrote it) or untracked (differs, never written) is a finding, with the fix: put the repo's differences in AGENTS.md's project notes, turn the skill off in `skills`, or `sync --force` the path.

## The `effect` differences

Kit's `effect` skill says the repo's AGENTS.md wins. A shoemaker region `effect-skill` in AGENTS.md says: error tags are `package/path/Name` (lint writes them), named service classes rather than `export * as` self-exports, no `ConfigProvider.fromDotEnv` or dotenv files, and lint comes from `shoemaker-oxlint-config`, not the pack `LINT.md` describes. Kit's files stay as they are.
