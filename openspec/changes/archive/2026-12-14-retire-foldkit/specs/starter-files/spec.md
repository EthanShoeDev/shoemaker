# Spec Delta

## REMOVED Requirements

### Requirement: A kind change replaces untouched starter files
**Reason**: Its scenarios were written for Foldkit, which shoemaker no longer has. The behavior is unchanged and continues as "Changing an app's kind replaces untouched starter files", whose scenarios use kinds shoemaker generates.
**Migration**: None; sync behaves the same.

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Doctor flags an unsynced kind change
Doctor SHALL report each app whose kind in the config differs from the kind in the lock, and SHALL say to run `shoemaker sync`.

#### Scenario: Kind changed, not synced
- **WHEN** the config sets `website` to `effect-ui` and the lock still records `tanstack-start`
- **THEN** doctor reports the mismatch for `website` and tells the developer to run `shoemaker sync`
