---
title: Lessons
description: Mistakes made while building shoemaker, how each was caught, and the rule it added.
order: 9
---

# Lessons

Each entry: what went wrong, how it was caught, the fix, and the rule it
added.

## A plan created a real bucket

`infra:plan` ran in a generated sample while the machine's default Alchemy
profile pointed at another account, and an Alchemy state bucket appeared
there: Alchemy creates its state store even on a plan. Its contents showed it
held only the sample's state, and it was deleted.

Rule: AGENTS.md forbids `infra:plan`, `deploy` and `destroy` in a generated
sample; infra templates are proven with typecheck and tests only, and
`test/e2e.test.ts` never runs `infra:*`.

## A formatter that is not a fixed point

oxfmt's Markdown printer reformats its own output on a second run (nested
lists and fenced blocks), so `oxfmt:check` could fail on files `oxfmt:fix`
had just written.

Rule: `shoemaker-oxfmt-config` ignores `**/*.md` for every repo.

## A check that wrote a file

`nix fmt` once wrote a file during the checks of a repo whose flake was
unlocked, so a fresh repo was dirty after running its own checks.

Rule: the e2e test fails when any check leaves a changed or untracked file.

## Prerendered pages that redirected

The wiki site prerendered `/plans/caching/`, but the router answers a path
with a trailing slash with a 301, so the build wrote redirects instead of
pages. Found by building the test fixture's site.

Rule: page links and prerender paths go through `sitePath`, and
`packages/wiki/test/build.test.ts` reads every built page.
