---
'shoemaker': patch
---

Fixes for repos with Effect UI and Foldkit apps.

- `effect-versions:check` leaves the `@effect/ui*` snapshots out. It read a
  pkg.pr.new URL as a version, so every report noted `@effect/ui` as "not on
  effect 4.x", and a snapshot whose commit SHA reads as a 4 (`4a1b…`) would
  have failed the check. Lockfile entries whose version is a URL now parse to
  the right package name.
- `oxfmt.config.ts` sets `tailwindStylesheet` from the first TanStack Start,
  Effect UI or Foldkit app, not only TanStack Start, and
  `.vscode/extensions.json` recommends the Tailwind extension for all three.
  oxfmt sorts classes in plain calls (`cn`, `clsx`, `cva`); it doesn't sort
  Effect UI's `h.div.class(…)` or Foldkit's `h.Class(…)` yet.

`bunx shoemaker@latest sync` picks both up.
