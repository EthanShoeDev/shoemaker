# Spec Delta

## MODIFIED Requirements

### Requirement: The command learns its stage
The runner SHALL set `ALCHEMY_STAGE` in the command's environment to the stage it loaded. Under `--only` it SHALL NOT: the command gets the shell's environment and the named values, and nothing else from the runner.

#### Scenario: A nested alchemy command
- **WHEN** `alchemy-shell --stage prod -- <command>` runs a command that reads `ALCHEMY_STAGE`
- **THEN** it reads `prod`

#### Scenario: A selection leaves the stage out
- **WHEN** `alchemy-shell --stage prod --only BOARD_TOKEN -- env` runs with no `ALCHEMY_STAGE` in the shell
- **THEN** the command's environment has `BOARD_TOKEN` and no `ALCHEMY_STAGE`

## ADDED Requirements

### Requirement: --only passes just the named values
`alchemy-shell --only NAME,... -- <command>` SHALL start the command with the shell's environment plus only the named values. Each value SHALL be the one an unfiltered run would pass for that name, shell overrides included. A name the stage did not load, or a list that names nothing, SHALL fail before the command starts, naming the problem and the stage. Masking SHALL cover the named values.

#### Scenario: Two values for a direnv dump
- **WHEN** `alchemy-shell --stage prod --only BOARD_URL,BOARD_TOKEN -- direnv dump` runs and the stage loads ten values
- **THEN** the dump holds the shell's own environment, `PATH` included, plus `BOARD_URL` and `BOARD_TOKEN`, and none of the other eight

#### Scenario: An empty list
- **WHEN** `alchemy-shell --only "" -- true` or `--only " , "` runs
- **THEN** the runner exits non-zero saying `--only` names no value, and the command never starts

#### Scenario: A misspelled name
- **WHEN** `alchemy-shell --only BORD_TOKEN -- true` runs and the stage loaded no `BORD_TOKEN`
- **THEN** the runner exits non-zero naming `BORD_TOKEN` and the stage, and the command never starts

### Requirement: --timeout bounds the load
`alchemy-shell --timeout <duration> -- <command>` SHALL fail when loading the stage's values takes longer than the duration. It SHALL exit non-zero, name the timeout, and not start the command. The command's own run time SHALL NOT count, and without the flag the load SHALL NOT time out.

#### Scenario: Unreachable backend
- **WHEN** `alchemy-shell --timeout 5s -- direnv dump` runs while the secrets backend does not answer
- **THEN** the runner exits non-zero after about five seconds naming the timeout, and starts nothing

#### Scenario: A long command
- **WHEN** `alchemy-shell --timeout 5s -- bun --watch src/bin.ts` loads its values in one second
- **THEN** the command keeps running past five seconds

### Requirement: The runner shows that the stage loaded
The runner SHALL log, at info, how many values it loaded for the stage, never their names or values at that level. A repo can then confirm its login reaches the backend without touching infrastructure.

#### Scenario: Checking a fresh login
- **WHEN** a developer runs `bun run shell --stage prod -- true` after setting up their alchemy profile
- **THEN** the runner logs `Loaded N values for stage prod`, with N above zero when the backend has values
