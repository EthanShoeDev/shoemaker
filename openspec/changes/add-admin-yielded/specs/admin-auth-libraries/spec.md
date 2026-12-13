# Spec Delta

## Purpose

Defines which auth libraries the admin core works over, what the admin needs from each, and how a project moves from one to another without changing its admin pages.

## ADDED Requirements

### Requirement: The admin works the same over either library
A project SHALL be able to mount the admin over Better Auth or over Yielded Auth. The users and audit APIs, permissions, refusals and audit entries SHALL be the same over both, and one scenario suite SHALL pass against each.

#### Scenario: Same page, other library
- **WHEN** an admin page written against the users API lists, bans and impersonates users in a project on Yielded Auth
- **THEN** each call answers as it does on Better Auth, and the audit log holds the same entries

#### Scenario: One suite
- **WHEN** the package's tests run
- **THEN** every `admin-user-management` and `admin-access` scenario runs against both adapters

### Requirement: The project's account table stays the project's
Over Yielded Auth, the admin SHALL keep roles, bans and impersonations in tables it owns, keyed by the account's id. It SHALL NOT need columns in the project's account table beyond those Yielded Auth requires.

#### Scenario: Roles on a mapped account table
- **WHEN** a project maps Yielded Auth to its existing `customer` table and an admin sets a user's roles
- **THEN** the `customer` table is unchanged and the user's next request carries the new roles

### Requirement: A ban ends every Yielded session
Over Yielded Auth, banning a user SHALL end every session the user holds, including sessions started by impersonation as them or by them, before the ban call answers.

#### Scenario: Banned during an impersonation
- **WHEN** an admin is impersonating a user and another admin bans the impersonating admin
- **THEN** the impersonation's next request is refused as signed out

### Requirement: Impersonation over Yielded is bounded and marked
Over Yielded Auth, an impersonation SHALL end within an hour of starting, however its cookies are handled, and every session it starts SHALL say which admin started it.

#### Scenario: An hour later
- **WHEN** an admin started an impersonation 61 minutes ago and the browser kept every cookie
- **THEN** the session is refused

#### Scenario: Marked
- **WHEN** an impersonated session calls an admin endpoint
- **THEN** the core sees who started it and refuses it as impersonated

### Requirement: Moving between libraries is documented
The release that adds an auth library SHALL carry numbered steps for moving an existing project to it. The steps SHALL say what the project's own account migration must carry (accounts, verified emails, roles, bans, OAuth links) and what it cannot (sessions, and password hashes a library can't verify). They SHALL NOT ship a migration of their own.

#### Scenario: A project on Better Auth moves
- **WHEN** a coding agent follows the steps in a project on Better Auth with Google and email-link sign-in
- **THEN** it writes the project's migration script, runs it against a copy of the database, and every existing user signs in afterwards with their admin roles intact
