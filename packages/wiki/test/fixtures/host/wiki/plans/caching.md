---
title: Caching plan
description: Cache datasets between runs.
---

# Caching plan

:Status[approved]{date="2026-12-21"}

## Shards

Shards are cached per run. :Status[idea]{date="2026-11-30"}

The cache key is the run's config hash:

```ts
const key = hash(config);
```

Its layout on disk:

```cachefile
runs/<hash>/shards
```
