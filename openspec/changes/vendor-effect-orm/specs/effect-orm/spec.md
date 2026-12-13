# Spec Delta

## Purpose

Defines what shoemaker's build of effect-orm adds to upstream on SQLite and D1, and how synced repos receive it while their code keeps importing upstream's name.

## ADDED Requirements

### Requirement: SQLite tables declare foreign keys
A SQLite table definition SHALL accept foreign keys on a column or across columns, with `ON DELETE` and `ON UPDATE` actions, and generated migrations SHALL create them in the table's `CREATE TABLE`.

#### Scenario: Child row without a parent
- **WHEN** a `gap_report` table declares `project_id` referencing `project.id` with `ON DELETE CASCADE`, its migration is applied to D1, and a row is inserted with an unknown `project_id`
- **THEN** the insert fails with effect-orm's typed foreign-key error naming the table

#### Scenario: Cascade
- **WHEN** the parent `project` row is deleted
- **THEN** its `gap_report` rows are gone

### Requirement: Changing a foreign key rebuilds the table safely
When a table's foreign keys change, `generate` SHALL write a rebuild of that table that keeps its rows. The rebuild SHALL refuse to run when another table references the rebuilt one, as rebuilds already do.

#### Scenario: Adding a foreign key to an existing table
- **WHEN** a foreign key is added to a table that already has rows and `generate` runs
- **THEN** the migration rebuilds the table with the key and every row survives

### Requirement: SQLite integer keys may autoincrement
A SQLite table SHALL be able to declare its integer primary key `AUTOINCREMENT`, and generated migrations SHALL emit it.

#### Scenario: Ids are never reused
- **WHEN** the row with the highest id is deleted and a new row is inserted
- **THEN** the new row's id is higher than the deleted one

### Requirement: Adopting a drizzle-kit folder keeps its keys
A baseline taken from a drizzle-kit SQLite folder SHALL read its foreign keys and `AUTOINCREMENT` columns, and a later `generate` against matching definitions SHALL write nothing.

#### Scenario: A Drizzle project moves its schema
- **WHEN** a project with a drizzle-kit 1.0 folder whose tables use foreign keys takes a baseline and declares the same tables in effect-orm
- **THEN** `generate` reports no changes

### Requirement: Repos import effect-orm by upstream's name
A synced repo that depends on `@maple-dev/effect-orm` SHALL resolve it to shoemaker's build at the pinned version, through its root catalog, without changing any import.

#### Scenario: A repo that uses effect-orm
- **WHEN** a workspace package depends on `@maple-dev/effect-orm` through the catalog and the repo syncs
- **THEN** the catalog resolves it to `shoemaker-effect-orm` at the pinned version and `sync --check` reports no drift
