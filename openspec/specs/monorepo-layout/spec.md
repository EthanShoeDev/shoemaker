# monorepo-layout Specification

## Purpose

Defines doctor's rule for what a generated monorepo's root package may depend on, so the root stays tooling and every package's dependencies point down the workspace, never at the root.

## Requirements

### Requirement: The root depends only on config and tooling packages
`shoemaker doctor` SHALL fail when the root `package.json` depends on a workspace package that isn't a config or tooling package. The failure SHALL name each such package. Its fix SHALL say to move what needs them into a workspace package, naming cross-package tests and `packages/integration` as the example. The rule SHALL have no allow-list.

#### Scenario: Root runs cross-package tests
- **WHEN** the root `package.json` depends on `@acme/model` and `@acme/layout` to run tests that span them
- **THEN** doctor fails naming both packages, and the fix says to move those tests into a workspace package such as `packages/integration` that depends on them

#### Scenario: Config package
- **WHEN** the root depends on `@acme/config`
- **THEN** doctor passes this check
