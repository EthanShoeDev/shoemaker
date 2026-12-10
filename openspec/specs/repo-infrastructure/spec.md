# repo-infrastructure Specification

## Purpose

Keeps this repository's own cloud resources and GitHub Actions credentials in code, deployed deliberately from a workstation, with every secret value held only in Infisical.

## Requirements

### Requirement: Actions secrets are declared in code
Every secret the workflows read SHALL be declared in the GitHub stack, which sets it from Infisical. A workflow SHALL NOT read a secret the stack does not declare.

#### Scenario: Release token rotated
- **WHEN** Ethan puts a new `RELEASE_TOKEN` in Infisical and deploys the GitHub stack
- **THEN** the repository's Actions secret holds the new token

#### Scenario: Undeclared secret
- **WHEN** a workflow reads a secret the GitHub stack does not declare
- **THEN** a check in CI fails and names it

### Requirement: No secret value is in the repository
No secret value or Infisical address SHALL be written in the repository. Deploying SHALL read secrets from Infisical through alchemy's Infisical login, held in the developer's alchemy profile outside the repository, and only from the instance in `INFISICAL_DOMAIN`.

#### Scenario: Deploy without the Infisical domain
- **WHEN** a stack is deployed without `INFISICAL_DOMAIN` set
- **THEN** it fails before sending anything or changing anything, naming the variable

#### Scenario: Profile pointing elsewhere
- **WHEN** a stack is deployed while the alchemy profile's Infisical login points at another host or at Infisical's cloud
- **THEN** it fails before sending anything, naming the profile command that fixes it

### Requirement: Stacks deploy only to the personal account
Each stack SHALL refuse to run with any Cloudflare credentials but the personal account's.

#### Scenario: Work profile active
- **WHEN** a stack is deployed while another alchemy profile is selected
- **THEN** it throws before reading or creating any state

### Requirement: Stacks are deployed by hand
The Infisical project, registry and GitHub stacks SHALL be deployed from a workstation by a person, at stage `prod`. No workflow SHALL deploy them.

#### Scenario: Merge to main
- **WHEN** a change to a stack is merged
- **THEN** nothing is deployed until Ethan runs the deploy

### Requirement: Stack code is checked like the rest
Every TypeScript file of the stacks SHALL be typechecked, linted and dead-code checked by the root checks.

#### Scenario: Type error in a stack
- **WHEN** `infra/github.run.ts` has a type error
- **THEN** `bunx turbo run lint:check` fails

### Requirement: This repo's stacks live in infra/
This repository's own stack files SHALL live in `infra/`, as generated repos' do, and its scripts, checks and task inputs SHALL name that folder.

#### Scenario: Deploying the GitHub stack
- **WHEN** Ethan runs `bun run infra:github`
- **THEN** alchemy deploys `infra/github.run.ts`
