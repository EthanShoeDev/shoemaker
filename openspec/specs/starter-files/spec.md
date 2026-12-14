# starter-files Specification

## Purpose

How sync treats the starter files it writes once and hands over to the repo: when it leaves them alone, and when it may replace or remove them because the app they were written for changed kind.

## Requirements

### Requirement: The lock records each app's kind
Sync SHALL record in `shoemaker.lock.jsonc` the kind of every app it generated, keyed by app name. A lock without kinds (written by an older shoemaker) SHALL still parse, and the next sync SHALL add them.

#### Scenario: Kinds recorded
- **WHEN** sync generates a repo with `{ name: 'site', kind: 'effect-ui' }`
- **THEN** the lock records `site` as `effect-ui`

#### Scenario: An older lock
- **WHEN** sync runs in a repo whose lock has no app kinds
- **THEN** it treats no app as changed kind and writes every app's kind into the lock

### Requirement: Starter files are never rewritten while the kind stays
Sync SHALL NOT rewrite or recreate an app's starter files while the app keeps the kind recorded in the lock, whether the user edited or deleted them.

#### Scenario: Edited starter survives
- **WHEN** a developer edits `apps/site/src/styles.css` and runs `shoemaker sync` without changing the app's kind
- **THEN** the file keeps the developer's content

### Requirement: A moved starter file is never written twice
When shoemaker moves a starter file to a new path, sync SHALL NOT write it at the new path while a copy is at the old one. It SHALL report a conflict naming the `git mv` to run, which `--force` does not override. A starter file the user deleted at the old path SHALL stay deleted at the new one.

#### Scenario: Synced before renaming
- **WHEN** a starter file moved and the repo still has it at the old path
- **THEN** sync leaves the old file alone, writes nothing at the new path and exits non-zero with the `git mv` to run

#### Scenario: Renamed
- **WHEN** the developer runs that `git mv` and syncs again
- **THEN** the file keeps the developer's content and the conflict is gone

### Requirement: A kind change keeps edited starter files
During a kind change, sync SHALL NOT overwrite or remove a starter file whose content differs from the lock's fingerprint. It SHALL report a file the new kind generates as a conflict, which `--force` replaces. It SHALL report an old-kind file the new kind does not generate as left in place.

#### Scenario: Edited file at a shared path
- **WHEN** the developer edited `src/styles.css` before changing the app's kind
- **THEN** sync reports `apps/<app>/src/styles.css` as a conflict naming the kind change, and `sync --force` replaces it

#### Scenario: Edited file only the old kind had
- **WHEN** the developer edited a starter file the new kind does not generate
- **THEN** sync leaves it on disk and reports it as no longer generated

### Requirement: Doctor flags an unsynced kind change
Doctor SHALL report each app whose kind in the config differs from the kind in the lock, and SHALL say to run `shoemaker sync`.

#### Scenario: Kind changed, not synced
- **WHEN** the config sets `website` to `effect-ui` and the lock still records `tanstack-start`
- **THEN** doctor reports the mismatch for `website` and tells the developer to run `shoemaker sync`

### Requirement: Changing an app's kind replaces untouched starter files
When an app's kind in the config differs from the kind in the lock, sync SHALL replace each of that app's starter files whose content still matches the lock's fingerprint with the new kind's version. It SHALL write the new kind's starter files that are missing, even ones the lock recorded as written before. It SHALL remove the old kind's untouched starter files the new kind does not generate.

#### Scenario: TanStack Start to Effect UI
- **WHEN** `website` changes from `tanstack-start` to `effect-ui` and nobody edited its starter files at paths both kinds generate
- **THEN** sync writes the Effect UI versions of those files and the lock records `website` as `effect-ui`

#### Scenario: A deleted starter file comes back
- **WHEN** the developer had deleted a starter file of the old kind at a path the new kind also generates, then changes the kind
- **THEN** sync writes the new kind's version instead of skipping it as deleted by the user

#### Scenario: An old-kind file the new kind lacks
- **WHEN** the old kind wrote an untouched starter file at a path the new kind does not generate
- **THEN** sync removes it and its lock entry
