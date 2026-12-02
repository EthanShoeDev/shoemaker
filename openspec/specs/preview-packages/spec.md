# preview-packages Specification

## Purpose

Lets another repo install this repo's packages as they are on `main` or in a pull request, without an npm release, from a registry this repo hosts.

## Requirements

### Requirement: Every push to main publishes every package
Every push to `main` SHALL publish a build of every publishable package. Each build SHALL be installable by its commit and by the latest of `main`.

#### Scenario: Merge to main
- **WHEN** a commit lands on `main`
- **THEN** `https://shoemaker-pkg.ethanshoe.dev/shoemaker-admin/<sha>` and `.../shoemaker-admin/branch:main` both resolve to that commit's build

### Requirement: Pull requests publish every package
Every pull request push SHALL publish a build of every publishable package, installable by `pr:<number>` and by `pr:<number>:<short-sha>`, and SHALL post the install links on the pull request.

#### Scenario: Admin change
- **WHEN** a pull request that changes `packages/admin` is pushed
- **THEN** `shoemaker-admin/pr:<number>` resolves to the build of that push, and the pull request shows the links

#### Scenario: Unchanged package
- **WHEN** a pull request does not change `packages/knip-config`
- **THEN** its build has the same content address as on `main`, and is stored once

### Requirement: A preview installs like the release
A preview build SHALL contain what an npm release of the same commit would: entry points in built output, and no `workspace:` or `catalog:` specs. A dependency on another package of this repo SHALL point at that package's build from the same publication.

#### Scenario: Install outside the repo
- **WHEN** a new Bun project depends on the preview of `shoemaker-admin` and imports `shoemaker-admin/access`
- **THEN** it installs with no overrides and typechecks against the built declarations

#### Scenario: Two packages from one commit
- **WHEN** a project installs the preview of `shoemaker` from a commit
- **THEN** the `shoemaker-*` packages it depends on resolve to builds of the same commit

### Requirement: A pinned build stays the same
A build's content address SHALL never point at other bytes, and identical builds SHALL share one address.

#### Scenario: Pin by content
- **WHEN** a project pins a build by its content address and `main` moves on
- **THEN** the project installs the same bytes as before, until that build expires

### Requirement: Builds expire on a known schedule
A pull request's builds SHALL live while it is open and one week after it closes. A build of `main` SHALL live one week after a newer push to `main`, and the latest build of `main` SHALL never expire.

#### Scenario: Old main build
- **WHEN** `main` has moved past a commit for more than a week
- **THEN** that commit's builds no longer resolve, and the latest build of `main` still does

### Requirement: Only this repository publishes
The registry SHALL accept a publication only from a GitHub Actions run of this repository, verified with GitHub, and SHALL need no publishing secret in the workflow. A run from a fork's pull request SHALL get only its pull request revision tag.

#### Scenario: Forged publication
- **WHEN** a request to publish names a run of another repository, or a run that did not upload its manifest
- **THEN** the registry refuses it and stores nothing

#### Scenario: Fork pull request
- **WHEN** a fork's pull request publishes
- **THEN** its builds are tagged only `pr:<number>:<short-sha>`, never a commit or `branch:main`

### Requirement: Publishing cannot grow without limit
A tarball SHALL be refused above a fixed size. A workflow run from a first-time outside contributor SHALL wait for approval before it can publish.

#### Scenario: Oversized tarball
- **WHEN** a package packs larger than the size limit
- **THEN** its publication is refused and nothing is stored

#### Scenario: Stranger opens pull requests
- **WHEN** an account that has never contributed opens a pull request
- **THEN** its workflows, publishing included, do not run until a maintainer approves them

### Requirement: npm releases are unchanged
Publishing previews SHALL NOT change what is released to npm, when, or under which versions.

#### Scenario: Release after previews
- **WHEN** the release workflow publishes after previews of the same commit
- **THEN** npm receives the same packages and versions it would have without the registry
