---
title: Setup
description: How to install the fixture and run it.
order: 1
---

# Setup

## Install

:::Steps
1. Clone the repo.
2. Run `bun install`.
:::

::::Tabs
:::Tab{label="bun"}
```sh
bun run train
```
:::
:::Tab{label="nix"}
```sh
nix run .#train
```
:::
::::

:::Details{summary="Why bun"}
One runtime for scripts and tests.
:::
