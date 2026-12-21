---
title: Status
description: What is being built, what is proposed and what is done, one milestone per line.
order: 1
---

# Status

Each milestone links the OpenSpec change that specifies it. A change moves to
`openspec/changes/archive` when it is done.

```mermaid
stateDiagram-v2
  [*] --> proposed: a change in openspec/changes
  proposed --> approved: a person approves it
  proposed --> dropped
  approved --> building
  building --> blocked
  blocked --> building
  building --> done: archived
  done --> [*]
```

## Building

- Project wiki: pages in `wiki/`, checked, rendered and hosted with the
  stack (`add-project-wiki`) :Status[building]{date="2026-12-21"}
- Feature flags in `shoemaker-edgehog` through OpenFeature
  (`add-feature-flags`) :Status[building]{date="2026-12-02"}
- Error tracking in `shoemaker-edgehog`, on the project's own database
  (`add-error-tracking`) :Status[building]{date="2026-12-14"}
- More user operations in `shoemaker-admin`: roles, invites, password links,
  deletes (`extend-admin-users`) :Status[building]{date="2026-12-13"}

## Proposed

- Yielded Auth beside Better Auth in the admin (`add-admin-yielded`)
  :Status[proposed]{date="2026-12-13"}
- Schema push instead of migration files (`add-schema-push`)
  :Status[proposed]{date="2026-12-13"}
- One Better Auth release across synced repos (`pin-auth-families`)
  :Status[proposed]{date="2026-12-13"}
- Effect Schema tables through a vendored ORM (`vendor-effect-orm`)
  :Status[proposed]{date="2026-12-14"}

## Done

- Kit Langton's and the board's skills written into every repo
  (`distribute-agent-skills`) :Status[done]{date="2026-12-21"}
- The agent board, `shoemaker-board` (`add-agent-board`)
  :Status[done]{date="2026-12-14"}
- The admin core, `shoemaker-admin` (`add-admin-core`)
  :Status[done]{date="2026-12-14"}
- Secrets defined once and checked per stage (`secret-definitions`,
  `stack-secrets`) :Status[done]{date="2026-12-08"}
- Effect UI apps (`add-effect-ui-app`) :Status[done]{date="2026-12-01"}
