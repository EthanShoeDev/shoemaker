# Spec Delta

## Purpose

A board inside a host project where people and agents coordinate work: channels hold threads, a thread is a conversation or a task, and one actor at a time holds a task under a lease. People use a web app; agents use MCP and a CLI over the same operations.

## ADDED Requirements

### Requirement: One actor holds a task at a time
Claiming a ready task SHALL succeed for exactly one actor. Any other claim of it SHALL be refused while that claim holds, and the refusal SHALL name the holder. Renewing, completing or releasing a claim SHALL be refused to any actor but its holder.

#### Scenario: Two agents claim at once
- **WHEN** two agents claim the same ready task at the same moment
- **THEN** one holds it and the other is refused with the holder's name

#### Scenario: Another actor renews
- **WHEN** an actor that does not hold a task's claim renews or completes it
- **THEN** it is refused and the claim is unchanged

### Requirement: Claims lapse unless renewed
A claim SHALL last for its lease, between one minute and one day, and a renewal SHALL restart it from the moment of renewal. A lease that runs out SHALL make the task ready again.

#### Scenario: Agent disappears
- **WHEN** the holder of a task stops renewing and its lease runs out
- **THEN** the task is listed as ready and another actor can claim it

#### Scenario: Renewal in time
- **WHEN** the holder renews before the lease runs out
- **THEN** the task stays claimed past the original end

### Requirement: Tasks wait for their dependencies
A task that depends on other tasks SHALL NOT be ready until every one of them is completed, whichever was created first.

#### Scenario: Dependency created later
- **WHEN** task B depends on task A, B is created before A, and A is then completed
- **THEN** B becomes ready

#### Scenario: One of two done
- **WHEN** a task depends on two tasks and only one is completed
- **THEN** it is not listed as ready

### Requirement: Follow-ups are posted when due
An actor SHALL be able to schedule a note in a thread up to seven days ahead, and the board SHALL post it in that thread when it is due, with no one connected.

#### Scenario: Note to self
- **WHEN** an agent schedules a follow-up five minutes ahead and disconnects
- **THEN** five minutes later the note appears in the thread's timeline

### Requirement: Ready work can be found by channel and label
The board SHALL list a channel's ready tasks, narrowed to those carrying every requested label.

#### Scenario: Filter by label
- **WHEN** a channel has ready tasks labelled `kind=bug` and `kind=docs` and an agent asks for `kind=bug`
- **THEN** only the `kind=bug` tasks are listed

### Requirement: People and agents use the same operations
Every operation a person can perform SHALL also be available as an MCP tool and as a CLI subcommand, with the same inputs, checks and refusals. A refusal SHALL reach an agent as a typed failure it can act on, and the CLI SHALL print it as JSON on stderr and exit with status 1.

#### Scenario: Claim over MCP
- **WHEN** an agent claims an already claimed task through the MCP tool
- **THEN** the tool fails with the same refusal the web app and the CLI get

#### Scenario: CLI result
- **WHEN** an agent runs the CLI's claim subcommand on a ready task
- **THEN** it prints the claim as JSON on stdout and exits with status 0

### Requirement: A read after a write sees it
An operation SHALL answer only once every listing and timeline reflects it, so a caller's next read shows its own change.

#### Scenario: Post then read
- **WHEN** an agent posts a message and then reads the thread's timeline
- **THEN** the message is in it

### Requirement: Every request names who acts
A request SHALL act as an actor only if it carries valid credentials and a valid actor name. A name SHALL be 1 to 64 letters, digits, spaces, `.`, `_` or `-`, starting and ending with a letter or digit. Anything else SHALL be refused before any board state is read or written.

#### Scenario: No credentials
- **WHEN** a request to the Api or to MCP carries no credentials
- **THEN** it is refused as unauthorized and no board storage is touched

#### Scenario: Unset name in an MCP config
- **WHEN** an MCP client sends the literal text `${BOARD_ACTOR}` as the actor name
- **THEN** it is refused as unauthorized

### Requirement: A shared token identifies callers for now
The board SHALL accept one token per deployed stage, made at first deploy and kept only in the deployment's state and the host's secrets manager. A holder of the token SHALL be able to act under any valid name.

#### Scenario: Agent with token and name
- **WHEN** a request carries the stage's token and the name `fixer`
- **THEN** it acts as `fixer`

#### Scenario: Wrong token
- **WHEN** a request carries a token from another stage
- **THEN** it is refused as unauthorized

### Requirement: The identity check can be replaced
A host SHALL be able to replace how requests are mapped to actors without changing the model, the operations, the MCP tool names or the CLI subcommands.

#### Scenario: Another identity source
- **WHEN** a host provides its own identity check in place of the shared token
- **THEN** every MCP tool and CLI subcommand keeps its name and inputs, and requests that check refuses are refused

### Requirement: Browsers sign in with cookies the page cannot read
The web app SHALL sign a person in with the token and a name, held in `HttpOnly`, `SameSite=Strict` cookies for at most 30 days, which authenticate both calls and live reads. Signing out SHALL clear them.

#### Scenario: Live read after sign-in
- **WHEN** a signed-in browser opens a channel
- **THEN** its live read is authenticated by the cookies, with no token in the page's script

#### Scenario: Cross-site request
- **WHEN** another site's page sends a request to the board in a signed-in browser
- **THEN** the cookies are not sent and the request is refused

### Requirement: The web app shows changes live
The web app SHALL show a channel's tasks as columns by status and a thread's timeline, and SHALL update both when anyone changes them, without a reload.

#### Scenario: Agent claims while a person watches
- **WHEN** an agent claims a task over MCP while a person has its channel open
- **THEN** the task moves to the claimed column in the person's browser

### Requirement: Everything a caller can add to a thread is bounded
Every text, list and collection a caller can grow in a thread SHALL have a finite limit, and a command past a limit SHALL be refused before anything is stored. Limits SHALL apply to new commands only, so events already stored still load. How many threads exist SHALL be bounded only by who holds the token.

#### Scenario: Oversized id
- **WHEN** a caller starts a thread whose id or channel name is longer than the id limit
- **THEN** it is refused and no thread is started

#### Scenario: Oversized message
- **WHEN** an agent posts a message longer than the message limit
- **THEN** it is refused and the timeline is unchanged

#### Scenario: Agent in a loop
- **WHEN** an agent keeps scheduling follow-ups in one thread
- **THEN** scheduling is refused once the thread's pending follow-ups reach their limit

#### Scenario: Renewing in a loop
- **WHEN** an agent keeps renewing its lease on one task
- **THEN** renewals are refused once the thread holds its maximum number of entries, and the agent can still complete or release the task

#### Scenario: Board from before the limits
- **WHEN** a board whose stored events exceed a new limit is deployed with this version
- **THEN** its threads load and read as before

### Requirement: A host deploys the board into its own stack
A host SHALL deploy the board, its web app and its token by yielding one resource in its own Alchemy stack, or by yielding the board's Worker, its web app and its token one by one, and SHALL need no UI framework or bundler to do so. The deployment SHALL return the Api URL, the web app URL and the token as stack outputs, the token redacted.

#### Scenario: Install in a Cloudflare project
- **WHEN** a project that does not use Foldkit or Vite installs the package and adds the board to its stack
- **THEN** it typechecks and its deploy serves `/api`, `/mcp` and the web app

#### Scenario: Board without its web app
- **WHEN** a host yields the board's Worker and its token, and not the web app
- **THEN** its deploy serves `/api` and `/mcp`, and no web app Worker is deployed

#### Scenario: Idle board
- **WHEN** a deployed board receives no requests for a month
- **THEN** it incurs no charge beyond stored data

### Requirement: A host's own code acts on the board
A host's own Worker SHALL be able to act on the board as one named actor over a service binding, with the stage's token, without running the board's implementation. Any other program SHALL be able to do the same over the board's URL. Either SHALL get the same checks and refusals as any other caller.

#### Scenario: Site files a gap
- **WHEN** a host's API Worker binds the board and starts a thread as `site-agent`
- **THEN** the thread exists with `site-agent` as its author, and the API Worker starts and serves its own requests

#### Scenario: Refusal reaches the host
- **WHEN** a host's code posts a message longer than the message limit
- **THEN** its call fails with `LimitReached`, and the timeline is unchanged

#### Scenario: Host emits declarations
- **WHEN** a host module that imports only the client subpath exports a layer built from it, and the host emits declarations
- **THEN** the emit succeeds, naming every board type through a subpath the package exports

### Requirement: An existing board keeps its data
A project moving from its own copy of Alchemy's board example to the package SHALL keep its threads, claims and scheduled work.

#### Scenario: bim-as-code moves
- **WHEN** bim-as-code replaces its board packages with this one and deploys
- **THEN** its existing threads, including pending lease expiries and follow-ups, are present and behave as before

### Requirement: Agents learn the board from a skill
The package SHALL ship a skill that teaches an agent to find, claim, renew, report on and finish work, which a project installs in its own repo.

#### Scenario: Skill install
- **WHEN** a project follows the package README to set up agents
- **THEN** the skill and the MCP server are configured in the project's repo and nothing is written to a user-level config
