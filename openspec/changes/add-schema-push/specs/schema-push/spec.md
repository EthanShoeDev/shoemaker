# Spec Delta

## Purpose

Defines how a project's database follows the schema in its code without migration files, on Postgres and D1, and which changes push refuses to make unless a person is there to confirm them.

## ADDED Requirements

### Requirement: The database follows the schema on deploy
When a project's schema differs from its database at deploy, push SHALL apply the statements that bring the database to the schema before the code that needs them is deployed. When nothing differs it SHALL apply nothing.

#### Scenario: A new nullable column
- **WHEN** a developer adds a nullable `bio` column to `profile` and deploys
- **THEN** the database gains the column and the new Worker version reads it

#### Scenario: Nothing changed
- **WHEN** the schema is unchanged since the last deploy
- **THEN** push runs no statement

### Requirement: Unattended push never loses data
Push without a person SHALL fail, apply nothing, and list the statements, when any statement would drop a table or column, truncate, narrow a type, or add a required column to a table with rows.

#### Scenario: A dropped column on deploy
- **WHEN** a developer deletes a column from the schema and deploys
- **THEN** the deploy fails before the Worker updates, listing the `DROP` and saying to run `db:push` locally

#### Scenario: Required column on an empty table
- **WHEN** a required column is added to a table with no rows
- **THEN** push applies it

### Requirement: A person can approve what deploy refuses
`db:push`, run by a person, SHALL show each data-losing statement and apply it only after confirmation.

#### Scenario: Dropping a column on purpose
- **WHEN** a developer runs `db:push` against a stage after removing a column, and confirms
- **THEN** the column is dropped and the next deploy's push finds nothing to do

### Requirement: Renames are declared
Push SHALL NOT guess whether a missing column or table was renamed. Unattended, an ambiguous change SHALL fail naming the rename hint that would resolve it. With the hint, push SHALL rename and keep the data.

#### Scenario: Renamed column without a hint
- **WHEN** `name` becomes `display_name` and the project deploys without a hint
- **THEN** the deploy fails, naming `profile.name -> profile.display_name` as the hint to add

#### Scenario: With the hint
- **WHEN** the hint is declared and the project deploys
- **THEN** the column is renamed and its values are kept

### Requirement: Push changes only its own tables
Push SHALL alter or drop only tables the project's schema declares. Tables owned by shoemaker products or by an auth library outside that schema SHALL be left untouched.

#### Scenario: Admin tables beside the app's
- **WHEN** a database holds `admin_audit` from `shoemaker-admin` and the project's schema doesn't declare it
- **THEN** push neither alters nor proposes to drop it

### Requirement: A dry run shows the statements
Push with `--dry-run` SHALL print every statement it would run, data-losing ones marked, and SHALL apply nothing.

#### Scenario: Checking before a deploy
- **WHEN** a developer runs a dry run against a stage with one added and one dropped column
- **THEN** both statements print, the drop is marked, and the database is unchanged

### Requirement: Postgres and D1 behave the same
Every `schema-push` scenario SHALL hold on Postgres and on D1.

#### Scenario: The suite
- **WHEN** the package's tests run
- **THEN** each scenario runs on PGlite and on Miniflare's D1
