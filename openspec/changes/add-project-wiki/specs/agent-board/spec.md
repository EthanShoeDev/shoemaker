# Spec Delta

## ADDED Requirements

### Requirement: The web app opens a thread from its URL
The web app SHALL give each thread an address that names its id, and opening that address SHALL show the thread's timeline once the person is signed in. An address naming a thread that does not exist SHALL say so instead of showing an empty timeline.

#### Scenario: Link from a wiki page
- **WHEN** a signed-in person opens the board app's address for thread `fix-checkout-500`
- **THEN** the app shows that thread's timeline

#### Scenario: Signed out
- **WHEN** a signed-out person opens a thread's address and signs in
- **THEN** the app shows that thread's timeline after sign-in

#### Scenario: Unknown thread
- **WHEN** a signed-in person opens the address of a thread id nobody started
- **THEN** the app says the thread was not found
