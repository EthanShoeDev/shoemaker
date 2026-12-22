---
title: shoemaker
description: What shoemaker is, who it serves and where to start reading.
---

# shoemaker

shoemaker keeps a set of Effect and Bun monorepos on one owner's current
preferences. It has two halves:

- **Shared tooling**: the `shoemaker-*` config packages (oxlint, oxfmt,
  TypeScript, knip) and the products a project calls (`shoemaker-admin`,
  `shoemaker-board`, `shoemaker-wiki`, ...).
- **The `shoemaker` CLI**: `init` scaffolds a repo from `shoemaker.config.ts`,
  `sync` rewrites what shoemaker owns when the preferences change, and
  `doctor` reports drift it can't rewrite.

```mermaid
flowchart LR
  subgraph shoemaker
    Versions[versions.ts] --> Gen[generators]
    Packages[shoemaker-* packages]
  end
  subgraph repo[a generated repo]
    Config[shoemaker.config.ts]
    Lock[shoemaker.lock.jsonc]
    Files[generated files]
  end
  Config --> Gen
  Gen --> Plan[sync plan]
  Lock --> Plan
  Plan --> Files
  Packages -->|npm| Files
  Files --> Doctor[shoemaker doctor]
```

A preference lives in code, so a change to one usually touches two places:
the package or generator that encodes it, and the doctor check that detects
drift from it. Generated repos then pick it up by bumping shoemaker and
running `sync`; [How sync works](./how-sync-works.md) explains why that never
overwrites their own edits.

:::Aside{type="tip" title="What it leaves out"}
Hosted services with a standing cost. Every product is meant to cost nothing
while a side project sits idle.
:::

## Where to read next

::::Cards
::LinkCard{title="Status" href="/status/" description="What is being built, and what is waiting."}
::LinkCard{title="Map" href="/map/" description="Where things live, and which folder a change starts in."}
::LinkCard{title="How sync works" href="/how-sync-works/" description="One sync, what it owns in a file, and how a generator change is proven."}
::LinkCard{title="Releases and previews" href="/releases/" description="npm releases, and preview builds of every push and pull request."}
::LinkCard{title="Configuration" href="/configuration/" description="Every option in shoemaker.config.ts."}
::LinkCard{title="Secrets and state" href="/secrets/" description="Choosing a state store, and defining, setting and reading secrets."}
::LinkCard{title="Deploys" href="/deploys/" description="Stages, Alchemy profiles, and deploying from CI."}
::LinkCard{title="Agent tooling" href="/agent-tooling/" description="MCP servers and skills shared between coding agents."}
::LinkCard{title="Lessons" href="/lessons/" description="Mistakes worth not repeating, and the rule each one added."}
::::

Requirements live in [`openspec/specs`](../openspec/specs/repo-options/spec.md)
and proposed changes in `openspec/changes`; pages link to them instead of
restating them. [README.md](../README.md) is the short introduction.
