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

A preference lives in code, so a change to one usually touches two places:
the package or generator that encodes it, and the doctor check that detects
drift from it.

What it leaves out: hosted services with a standing cost. Every product is
meant to cost nothing while a side project sits idle.

## Where to read next

- [Status](./status.md): what is being built, and what is waiting.
- [Map](./map.md): where things live, and which folder a change starts in.
- [Lessons](./lessons.md): mistakes worth not repeating, and the rule each
  one added.
- Requirements live in [`openspec/specs`](../openspec/specs/repo-options/spec.md)
  and proposed changes in `openspec/changes`; pages link to them instead of
  restating them.
- [README.md](../README.md) is the reference for every option and command.
