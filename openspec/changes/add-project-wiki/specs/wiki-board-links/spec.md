# Spec Delta

## Purpose

Connects wiki pages to the board's threads, so a page can point at the conversation or task where its decision was made or its work is happening.

## ADDED Requirements

### Requirement: A page can name a board thread
A page SHALL be able to name a board thread inline as `:Thread[<label>]{id="<thread-id>"}`. An `id` that is not a valid board thread id SHALL fail `wiki check` with the file and line.

#### Scenario: Valid reference
- **WHEN** a plan page has `:Thread[the claim discussion]{id="fix-checkout-500"}`
- **THEN** `wiki check` passes

#### Scenario: Id past the board's limit
- **WHEN** a page names a thread with an id longer than the board's id limit
- **THEN** `wiki check` fails with the file and line

### Requirement: A thread reference links into the board app
When the wiki knows the board app's URL, a thread reference SHALL render as a link that opens that thread in the board app. When it does not, the reference SHALL render as its label followed by the thread id, and the build SHALL still pass.

#### Scenario: Hosted wiki in the board's stack
- **WHEN** a hosted wiki is deployed in a stack that also deploys the board
- **THEN** each thread reference links to that stage's board app, opened at the thread

#### Scenario: No board
- **WHEN** a wiki is built with no board app URL
- **THEN** each thread reference renders as its label and id, with no link

### Requirement: Checking thread references is offline
`wiki check` SHALL NOT contact the board. A reference to a thread that does not exist on the board SHALL pass the check.

#### Scenario: Check with no network
- **WHEN** `wiki check` runs with no network and a page names a thread
- **THEN** the check's result depends only on the repo's files
