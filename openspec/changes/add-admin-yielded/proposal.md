# Proposal

## Why

Yielded Auth (`@yielded/auth`) fits Effect better than Better Auth: its contract is a Schema, its configuration is Layers, and auth is called as an Effect. Projects can't try it, because everything shoemaker offers around auth, `shoemaker-admin` above all, runs only on Better Auth, and Yielded has no admin plugin. Yielded leaves accounts, roles and policy to the application, which is where `shoemaker-admin` already keeps them, behind two ports. A second implementation of those ports gives a project the same admin on either library.

Needs `add-admin-core` archived first and `pin-auth-families` released. Later steps are in `openspec/ROADMAP.md`.

## What Changes

- `shoemaker-admin` gains a `/yielded` entry: `AdminSessions`, `UserDirectory` and `PasswordLinks` over Yielded Auth and the project's subject table. It covers list, view, ban, unban, impersonate, set roles, invite, password links and delete, with the same API, permissions and audit as the Better Auth entry.
- The admin's own state (roles, bans, impersonations) lives in tables `shoemaker-admin` owns, keyed by subject id, so the project's account table only needs what Yielded already requires.
- Impersonation, which Yielded doesn't offer, is built here: at most an hour, marked with who started it, ended by a ban of either party.
- One scenario suite runs against both adapters, so the two can't drift.
- The changeset carries numbered steps for moving an existing repo between auth libraries. The account migration itself is the project's own script, because accounts are shaped by each project. The steps say what it must carry and what it can't.
- bim-as-code moves from Better Auth to Yielded Auth in its own checkout, following those steps, as the first real use.

## Capabilities

### New Capabilities

- `admin-auth-libraries`: which auth libraries the admin core works over, what each must provide, and how a project moves between them.

### Modified Capabilities

None. The admin's behavior is the same on either library: `admin-access`, `admin-user-management` and `admin-audit-log` (created by `add-admin-core`) hold unchanged.

## Impact

- **Package**: `packages/admin` gains `src/yielded/`, the `/yielded` subpath, migrations for its tables, and optional peers on `@yielded/auth` and `@yielded/auth-persistence`. The import-graph test keeps `/yielded` and `/better-auth` from importing each other.
- **Tests**: the Better Auth scenario tests become one suite run against both adapters.
- **Other repos**: bim-as-code, in its own checkout. Its deploy is Ethan's to run.
