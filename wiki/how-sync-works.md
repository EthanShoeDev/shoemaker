---
title: How sync works
description: What happens when shoemaker sync runs, why it never overwrites an edit, and how a generator change is proven before it ships.
order: 3
sources: packages/cli/src/engine/types.ts, packages/cli/src/engine/plan.ts, packages/cli/src/commands/sync.ts, packages/cli/test/e2e.test.ts
verified: f3ee33bb027768095505c4c4adeacf09ba4fea92
---

# How sync works

A repo made by shoemaker keeps its choices in `shoemaker.config.ts`, and
everything shoemaker writes follows from that file and the CLI's version.
`shoemaker sync` renders the repo again and writes what changed, so a new
preference reaches every repo with one version bump and one sync.

The hard part is the repo's own edits. Sync can only rewrite a file it can
prove nobody touched, so it remembers what it wrote.

## One sync

```mermaid
sequenceDiagram
  participant You
  participant CLI as shoemaker sync
  participant Gen as generators
  participant Repo as repo and lock
  You->>CLI: bunx shoemaker sync
  CLI->>Gen: shoemaker.config.ts
  Gen-->>CLI: files, tasks, env, catalog
  CLI->>Repo: read each file and the lock
  CLI->>CLI: plan every file
  CLI->>Repo: refuse a dirty git tree
  CLI->>Repo: write creates and safe updates, then the lock
  CLI-->>You: conflicts, to merge or --force
```

- **Generators are pure**: config in, files out. Each one covers a concern
  (root tooling, the task runner, apps, infra, OpenSpec, skills, the wiki),
  and renderers then build the files that need all of them, such as the root
  catalog, `turbo.jsonc` and `flake.nix`. They read no files: given the
  same config and the same installed dependencies, they render the same
  repo.
- **Every version comes from
  [`versions.ts`](../packages/cli/src/versions.ts)**. A dependency without a
  pin fails generation instead of emitting `latest`.
- **The lock**, `shoemaker.lock.jsonc`, records a fingerprint of what sync
  last wrote to each file. Comparing the file on disk with that fingerprint
  is how sync tells its own writes from someone's edit.
- **Git is the undo.** Sync plans first, and refuses to write over
  uncommitted changes. `--dry-run` and `--check` only print, so they run on
  a dirty tree.

## What sync owns in a file

A generated file has one of four strategies, and each owns a different part
of the file:

::::Cards
:::Card{title="owned" icon="lock"}
The whole file, rewritten every sync: `turbo.jsonc`, tsconfigs, workflows.
:::
:::Card{title="seed" icon="pencil"}
Written once when missing, then the repo's: app source, README, wiki pages.
:::
:::Card{title="managed" icon="list"}
Only the text between `shoemaker:begin <id>` and `shoemaker:end <id>`, as
in AGENTS.md. The rest is the repo's.
:::
:::Card{title="json-merge" icon="database"}
Only the keys it lists, deep merged into the file: `package.json` scripts
and dependencies.
:::
::::

The strategy decides how much of a file the fingerprint covers: the whole
file, the region bodies or the owned keys. A dependency version is left out
of it, so a repo that raises a version past shoemaker's keeps it.

## Each file's plan

```mermaid
flowchart TD
  File[a generated file] --> Disk{on disk?}
  Disk -->|missing| Create[create]
  Disk -->|a seed| Skip[skip]
  Disk -->|same as generated| Unchanged[unchanged]
  Disk -->|differs| Base{matches the lock?}
  Base -->|yes| Update[update]
  Base -->|no entry| Untracked[untracked]
  Base -->|edited| Conflict[conflict]
```

Sync writes creates and updates and leaves everything else as it is. A
conflict is printed with its diff, and the run fails until it is merged by
hand or `--force '<glob>'` takes the generated version. A file sync wrote
that has since been deleted stays deleted: a seed is skipped, and an owned
file is a conflict until it is listed in `unmanaged` or restored.

In a repo being adopted, sync never drops a list entry from `package.json`: the
file is a conflict naming the entries until you remove them by hand, and
`--force` doesn't override that.

:::Aside{type="caution" title="Seeds never change after the first sync"}
A fix to a seed reaches new repos only. When an existing repo needs it, the
change's changeset carries numbered steps a coding agent follows in that
repo, instead of a codemod.
:::

`sync --check` is the same plan without writing: it exits 1 when any file
would change. A generated repo's CI runs it, so drift from the config fails a
build instead of waiting for the next sync.

`shoemaker doctor` covers what a sync can't rewrite: a seed that fell behind
a convention, an Alchemy profile, a script someone renamed. It reads any repo
and changes nothing.

## Proving a generator change

A change to a generator is proven by generating real repos from it, not by
reading its output:

:::Steps
1. `bun run test` packs this repo's packages into tarballs, so the samples
   install what would be published, not what is on npm.
2. Each preset in
   [`test/presets.ts`](../packages/cli/test/presets.ts) is written as a
   `shoemaker.config.ts` and synced with the local CLI.
3. The sample installs, runs every check it defines, and fails if a check
   leaves a changed or untracked file behind.
4. `sync --check` must report nothing: a generator that writes something a
   second sync would change is a bug.
:::

The samples stay in `.e2e/<preset>` to inspect. `bun run wizard:local` runs
the interactive `init` against the same tarballs.

:::Aside{type="danger" title="Never plan or deploy a sample's infra"}
Alchemy creates its state store even on a plan, and this machine has real
cloud credentials. Infra templates are proven with typecheck and tests only;
[Lessons](./lessons.md#a-plan-created-a-real-bucket) has the story.
:::
