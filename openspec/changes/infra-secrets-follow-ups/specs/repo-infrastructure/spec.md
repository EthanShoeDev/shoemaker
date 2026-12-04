# Spec Delta

## MODIFIED Requirements

### Requirement: Stack code is checked like the rest
Every TypeScript file of the stacks SHALL be typechecked, linted and dead-code checked by the root checks.

#### Scenario: Type error in a stack
- **WHEN** `infra/github.ts` has a type error
- **THEN** `bunx turbo run lint:check` fails

## ADDED Requirements

### Requirement: This repo's stacks live in infra/
This repository's own stack files SHALL live in `infra/`, as generated repos' do, and its scripts, checks and task inputs SHALL name that folder.

#### Scenario: Deploying the GitHub stack
- **WHEN** Ethan runs `bun run infra:github`
- **THEN** alchemy deploys `infra/github.ts`
