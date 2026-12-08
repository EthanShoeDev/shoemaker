# dev-shell Specification

## Purpose

Defines the generated nix/direnv entry point: which part of `.envrc` sync owns, and how a repo can deliberately load a few secrets into its dev shell through the Alchemy runner.

## Requirements

### Requirement: Sync owns only the flake region of .envrc
Sync SHALL write `.envrc` as a managed file. Its shoemaker region SHALL hold `use flake`, and sync SHALL keep every line outside the region as the repo wrote it.

#### Scenario: A repo line survives sync
- **WHEN** a repo adds a line below the shoemaker region of `.envrc` and runs sync
- **THEN** the line is still there and `sync --check` reports no drift

#### Scenario: New repo
- **WHEN** sync generates a repo
- **THEN** `.envrc` holds one shoemaker region containing `use flake` and nothing else

### Requirement: Sync never loads secrets into the dev shell
Sync SHALL NOT write any line that loads secrets into `.envrc`, and `shoemaker.config.ts` SHALL have no field for one. Loading values into the shell is a choice a repo makes in its own lines.

#### Scenario: New repo with secrets
- **WHEN** sync generates a repo with `secrets: 'infisical'`
- **THEN** `.envrc` runs no secrets command

### Requirement: The README shows a guarded direnv line
When `secrets` is `infisical`, the generated README SHALL show the line a repo may add below the `.envrc` region. The line runs the runner with `--stage`, `--only` and `--timeout` (and `--profile` when `infra.profile` is set, as the generated scripts do), feeding `direnv dump` to `direnv_load`. When the load fails, it logs an error and leaves the rest of the dev shell loaded.

#### Scenario: Generated README
- **WHEN** sync generates a repo with `secrets: 'infisical'`
- **THEN** its README shows the `direnv_load` line with `--only` and `--timeout`, guarded with `|| log_error`

#### Scenario: A repo with a named profile
- **WHEN** the config sets `infra.profile: 'personal'`
- **THEN** the README's line passes `--profile personal`

#### Scenario: A failed load
- **WHEN** a repo uses the documented line and Infisical is unreachable
- **THEN** direnv logs the error, the flake's dev shell still loads, and no secret is in the shell

### Requirement: The README warns what a loaded shell exposes
The README section with the direnv line SHALL warn that values loaded into the shell:
- are unmasked;
- are readable by every command in it, coding agents included;
- override Alchemy's secret providers for every command in it, deploys included.

It SHALL advise loading only values that are safe in that shell.

#### Scenario: Reading the warning
- **WHEN** a developer reads the README's direnv section
- **THEN** it states the three exposures before the line, and the example loads two named values, not the stage
