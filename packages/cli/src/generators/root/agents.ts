import { Array } from 'effect';

import {
  EFFECT_UI_KINDS,
  hasAgentToolingSync,
  hasEffectUi,
  hasInfraScripts,
  hasWiki,
  type ShoemakerConfig,
} from '../../config/schema.ts';
import type { Generator } from '../../engine/types.ts';
import { profileOf } from '../infra/profile.ts';
import { hasOpenspec } from '../openspec/index.ts';
import { managed, owned, region } from '../shared.ts';
import { enabledSkills } from '../skills/index.ts';

// The stacks refuse any other profile; an agent that meets the refusal
// must not talk its way past it.
const profileRule = (config: ShoemakerConfig) => {
  const profile = profileOf(config);

  return profile === undefined
    ? ''
    : `
- Alchemy runs only under the \`${profile}\` profile (\`infra.profile\`). If a
  stack refuses the profile, stop and tell the user: never pass another
  \`--profile\` or change \`ALCHEMY_PROFILE\` to get past it.`;
};

const stackFilesRule = (config: ShoemakerConfig) =>
  config.infra.kind === 'alchemy'
    ? `
- A file named \`*.run.ts\` is an Alchemy stack, deployed by path: the root
  \`alchemy.run.ts\` and any in \`infra/\`. It default-exports one Stack and
  runs \`Effect.runSync(refuseOtherProfiles)\` first; files in \`infra/\`
  never import it. Every other file in \`infra/\` is code the stacks share.`
    : '';

// Which commands touch real infrastructure: the generated scripts, or
// Alchemy itself when the repo runs it through its own commands.
const infraRule = (config: ShoemakerConfig) => {
  if (config.infra.kind === 'alchemy' && config.infra.agentsMayRun === true) {
    return hasInfraScripts(config)
      ? `Run \`infra:dev\`, \`infra:plan\` and \`infra:deploy\` when the task
  needs them, without asking first. Never run \`infra:destroy\` without the
  user's permission.`
      : `Run Alchemy (\`alchemy dev\`, \`plan\` and \`deploy\`, or a script that
  runs one) when the task needs it, without asking first. Never run
  \`alchemy destroy\` without the user's permission.`;
  }

  return hasInfraScripts(config)
    ? `Never run \`infra:dev\`, \`infra:plan\`, \`infra:deploy\` or
  \`infra:destroy\` without the user's permission: a remote state store is
  created on first use, even by a plan, and local cloud credentials make that
  real.`
    : `Never run Alchemy (\`alchemy dev\`, \`plan\`, \`deploy\` or \`destroy\`,
  or a script that runs one) without the user's permission: a remote state
  store is created on first use, even by a plan, and local cloud credentials
  make that real.`;
};

const workflow = (config: ShoemakerConfig) => {
  const verifyCommand =
    config.taskRunner === 'nx'
      ? 'bunx nx run-many -t lint:check typecheck -p <affected-package>'
      : 'bunx turbo lint:check typecheck --filter=<affected-package>';

  return `## Workflow

- Work in focused, reviewable steps. Do not silently expand the current task
  into a broader refactor.
- Never use \`git stash\` without the user's permission.
- ${infraRule(config)}${profileRule(config)}${stackFilesRule(config)}
- Before creating a pull request or declaring a code-changing task complete,
  run lint and typecheck on each affected package:

  \`\`\`sh
  ${verifyCommand}
  \`\`\`

- Do not rerun lint and typecheck after every intermediate edit.
- Use \`lint:check\` for verification. \`lint\` runs fixers and may modify the
  working tree; run it only when intentionally applying fixes.
${
  config.testRunner === 'bun'
    ? "- Tests run on Bun's built-in runner: `bun run test` at the root, or\n  `bun test` in a package."
    : "- Use `bun run test` to invoke Vitest. Do not use `bun test`, which runs\n  Bun's built-in test runner instead."
}

## Bun

Bun is the only package manager. Use \`bun install\`, \`bun run <script>\`,
\`bunx\`, and \`bun <file>\`; never npm, yarn, pnpm, npx, or ts-node. Every
dependency version lives in the root \`workspaces.catalog\`; packages depend on
\`catalog:\` (\`bun run catalog:check\` enforces it).`;
};

// Alchemy loads its own secrets, so nothing that runs it goes in the runner.
const noWrapRule = (config: ShoemakerConfig) =>
  hasInfraScripts(config)
    ? `Never wrap \`infra:*\`
  scripts in the runner: Alchemy loads \`infra/infisical.ts\` itself.`
    : `Never wrap Alchemy in
  the runner: it loads \`infra/infisical.ts\` itself.`;

const secretsRegion = (config: ShoemakerConfig) => {
  if (config.secrets !== 'infisical') return '';

  const rule = `## Secrets

- The Alchemy stack's \`secrets\` list (\`infra/infisical.ts\`) is the only
  source of secrets for deploys, local app processes and one-off commands.
- Define each secret once with \`Secret\` (\`shoemaker-alchemy/secrets\`),
  with a description, beside the code that reads it:
  \`Secret.redacted('NAME', { description })\`, plus \`schema\`, \`stages\` or
  \`Secret.optional(...)\` when the value needs them. Effect code reads it by
  yielding the definition (\`yield* DatabaseUrl\`), never with an inline
  \`Config\` read of the same name, and never with raw \`process.env\`
  (\`effecttsgo/process-env-in-effect\` enforces it). Code outside Effect
  (Vite, Expo, plain scripts) reads \`process.env\`, which the runner fills.
  \`secretDefinitions\` in \`alchemy.run.ts\` collects every module that
  defines one: add a new package's module there.
- \`bun run secrets:check --stage <stage>\` proves every definition a stage
  needs has a valid value in Infisical, without printing any. Run it when a
  command fails for a missing value; \`bun run shell\` runs it before starting
  a command.
- An Effect script reads a stage's secrets in its own process: provide
  \`StackSecrets.layer({ stage: 'prod', require: [...] })\`
  (\`shoemaker-alchemy/stack-secrets\`), listing every definition it reads so
  a missing value fails before any work, and run it directly with \`bun\`.
  Never wrap an Effect script in \`bun run shell\`. The layer never reads the
  shell's environment, so a dev value exported there can't stand in for
  prod's. A script that reads two stages provides \`StackSecrets.loader()\`
  and reads each value with \`StackSecrets.at(stage)\`.
- Run commands outside Effect (shell scripts, Vite, build tools) with a
  stage's secrets via
  \`bun run shell --stage <stage> -- <command>\` (default stage \`dev_$USER\`;
  pass \`--stage prod\` for production). A \`$VAR\` in that command line is
  expanded by your shell before the runner loads anything, so reference
  loaded values inside \`sh -c '...'\` (\`-- sh -c 'psql "$DATABASE_URL"'\`).
  Piped output shows loaded values as \`<redacted>\`. ${noWrapRule(config)}
- Who writes a value and who reads it decides how it is named and passed:
  - A value only a person holds (a third-party API key, a database URL) is
    defined with \`Secret\` in the module or layer that uses it (the database
    URL in the database package), or in root \`secrets.ts\` for scripts,
    builds, tools and CI. Other code imports the definition or that layer
    instead of repeating the name. If a value is missing, ask the user to set
    it with \`bun run secrets:set NAME --stage <stage> < file\` or in the
    Infisical UI. Pipe the value from a file or let the user type it at the
    prompt; never \`echo\` it or put it on a command line, where it lands in
    shell history and this transcript.
  - A value a stack creates for a runtime the same stack deploys (a Worker, a
    Lambda) is bound, not published: pass the resource's \`Output\` in that
    Worker's \`env\`. A process \`bun run shell\` starts (a Bun app's \`dev\`,
    a script) is not such a runtime.
  - A value a stack creates for our own code outside its bindings is written
    by that stack with \`Infisical.Secret\`. The module that reads it owns the
    definition, with \`filledBy: 'stack'\` (\`BoardToken =
    Secret.redacted('BOARD_TOKEN', { description, filledBy: 'stack' })\`),
    and the stack imports it downward (from a root \`infra/\` file, by
    relative path) and writes under \`Secret.nameOf(BoardToken)\`, never the
    other way round. \`secrets:set\` refuses such a value: deploy the stack.
    Never add a central secrets file beyond root \`secrets.ts\`.
  - A value a stack creates for someone else's code (Alchemy's providers in
    CI, a GitHub Action) is written with \`Infisical.Secret\` under the name
    that reader expects, as \`infra/github.run.ts\` writes
    \`CLOUDFLARE_API_TOKEN\`.
- Never put a secret or setting in a dotenv file (\`.env\`, \`.env.local\`,
  etc.) or list \`Alchemy.Secrets.DotEnv\` in a stack.
- Infisical's URL comes from \`INFISICAL_DOMAIN\`, which every machine of the
  user's sets. Never write it in the repo, or its commits, issues and pull
  requests. If the variable is unset, ask: do not guess, and do not fall back
  to Infisical's cloud.
- On a workstation, Alchemy authenticates through the user's alchemy profile
  (\`~/.alchemy\`, outside every repo, the one credential file allowed); in CI
  through GitHub's OIDC token.
- \`bunx shoemaker doctor\` checks all of this.`;

  return `\n${region('secrets', rule, '<!--')}\n`;
};

const codeStyle = (config: ShoemakerConfig) => `## Code style

- Prefer concise, simple solutions. Propose a simpler approach when one exists.
- Prefer inferred TypeScript types. Do not add return types or annotations the
  compiler can infer.
- Comments only for a non-obvious *why*. Lint directives and the reason text a
  lint rule requires are the exception.
- Every \`oxlint-disable\` directive needs a description:
  \`// oxlint-disable-next-line <rule> -- <reason>\`.
- Zero warnings: rules are \`error\` or \`off\`, and every rule change in
  \`oxlint.config.ts\` carries a one-line reason above it.

## Effect

- Effect v4 everywhere. Write effectful functions with \`Effect.fn\`, model
  failures as tagged errors, and log with \`Effect.log\`, not \`console\`.
- A log names its event, lowercase and dotted (\`'users.invite_failed'\`),
  with the values in \`Effect.annotateLogs\` and a cause as the second
  argument (\`effect-logs/log-event-name\` enforces it).
- Only an entry point runs an Effect (\`Effect.run*\`, \`runMain\`): a file
  named \`bin.ts\`, \`src/main.ts\`, \`src/worker.ts\`, \`entry.ts\`,
  \`entry.*.ts\`, \`*.runtime.ts\` or \`*.run.ts\`, or under \`scripts/\`
  or \`bench/\`.
  Everywhere else, return the Effect to its caller.
- Failures stay typed: no \`Effect.die\`, \`orDie\`, \`throw\` or \`try\`. An
  error's \`_tag\` is its deterministic key (package/path/Name), which
  \`bun run lint\` writes for you.
${config.testRunner === 'bun' ? '- Tests use `bun:test`: a test returns its Effect run with\n  `Effect.runPromise`, never an `async` function.' : '- Tests use `@effect/vitest`: `it.effect` with `assert`.'}
- Time comes from \`Clock\` (and \`TestClock\` in tests), never \`Date.now()\`.
- Read environment variables and secrets through Effect \`Config\`, never raw
  \`process.env\` (\`effecttsgo/process-env-in-effect\` enforces it).`;

// Skill folders shoemaker writes, as AGENTS.md names them.
const shoemakerSkillNames = (
  config: ShoemakerConfig,
  skills: ReadonlyArray<string>,
) => [
  ...(hasOpenspec(config) ? ['`openspec-*`'] : []),
  ...Array.map(skills, (name) => `\`${name}\``),
];

const agentToolingSync = (
  config: ShoemakerConfig,
  skills: ReadonlyArray<string>,
) => `### Shared MCP servers and skills

Claude Code, Antigravity CLI and Codex share one set of project MCP servers
and skills, kept in \`.rulesync/\`:

- MCP servers: \`.rulesync/mcp.jsonc\`. A field one harness needs differently
  goes in its \`claudecode\`, \`antigravity-cli\` or \`codexcli\` block, under
  the same server ID. Never write a credential's value: name its environment
  variable (\`\${VAR}\`, which Claude Code expands; \`envVars\`, which Codex
  passes to a stdio server).
- Skills: \`.rulesync/skills/<name>/SKILL.md\`, with the files it reads beside
  it.

\`bun run agents:sync\` writes them to each harness (\`.mcp.json\`,
\`.agents/mcp_config.json\`, \`.codex/config.toml\`, \`.claude/skills/\`,
\`.agents/skills/\`); \`bun run agents:sync --dry-run\` previews. Commit the
sources and the files it writes together, and never edit those files: the
root lint check runs \`bun run agents:check\`, which fails when they differ
from \`.rulesync/\` or when a harness declares a server the source does not
(or lacks one it does). Removing a server from the source removes it
everywhere; removing a skill leaves its copies in \`.claude/skills/\` and
\`.agents/skills/\`, so delete those too.

A server or skill added through a harness (\`claude mcp add\`, \`codex mcp
add\`, Antigravity's MCP settings) is overwritten by the next sync. Import it
first, one harness at a time:

1. Import into a scratch folder, naming the harness (\`claudecode\`,
   \`antigravity-cli\` or \`codexcli\`; skills from \`.agents/skills/\` come
   in through \`codexcli\`):

   \`\`\`sh
   repo=$PWD scratch=$(mktemp -d)
   (cd "$scratch" && "$repo/node_modules/.bin/rulesync" import \\
     --targets codexcli --features mcp,skills --output-root "$repo")
   diff -ru .rulesync "$scratch/.rulesync"
   \`\`\`

2. Review the diff: keep what is new, and compare a server or skill whose
   name both sides define but differently.
3. Copy what you keep into \`.rulesync/\` (a harness-only difference into
   that harness's block), then run \`bun run agents:sync --dry-run\`, \`bun run
   agents:sync\` and \`bun run agents:check\`.${
     Array.isReadonlyArrayNonEmpty(shoemakerSkillNames(config, skills))
       ? `

These skills are shoemaker's, and \`shoemaker sync\` rewrites them:
${Array.join(shoemakerSkillNames(config, skills), ', ')}. An import brings them
in too, but never move them into \`.rulesync/\`.`
       : ''
   }`;

const tooling = (
  config: ShoemakerConfig,
  skills: ReadonlyArray<string>,
) => `## Tooling

Repo tooling (lint, format, tsconfig, task graph, CI, nix shell, this file's
shoemaker regions) is generated by \`shoemaker\` from \`shoemaker.config.ts\`. To change
or update it, edit \`shoemaker.config.ts\` or bump \`shoemaker-*\`, then run
\`bun run shoemaker:sync\`. Do not hand-edit text between \`shoemaker:begin\` and
\`shoemaker:end\` markers: the next sync rewrites it.

Every TypeScript file is typechecked, linted and dead-code checked wherever it
sits: a new folder (\`infra/\`, \`scripts/\`, \`apps/web/e2e/\`) needs no config
change. \`bun run ts-coverage:check\` fails on any file no tsconfig includes.

Generated tooling never decides where the user's files go. Put a file where
the user asked, or where the docs for the tool it belongs to say, and never
move or rename one to fit the tooling. If generated tooling stands in the way
of what the user asked for, say so before working around it. The way forward,
in order: an option in \`shoemaker.config.ts\`, then listing the file under
\`unmanaged\` there, telling the user that the file stops receiving shoemaker's
updates.

Agent tooling is project-local. Skills, commands, plugins and MCP servers go in
this repo (${
  hasAgentToolingSync(config)
    ? '`.rulesync/`'
    : '`.agents/skills`, `.claude/skills`, `.mcp.json`'
}), never in the home directory (\`~/.claude\`, \`~/.agents\`,
\`~/.codex\`) or a user or global scope, where they load in every other
project. Installing a CLI globally is fine.${
  hasAgentToolingSync(config) ? `\n\n${agentToolingSync(config, skills)}` : ''
}`;

const openspec = `## OpenSpec

- Specs live in \`openspec/specs\`, proposed changes in \`openspec/changes\`. Use
  the \`openspec-*\` skills to propose, apply and archive a change.
- \`shoemaker sync\` writes those skills, so do not run \`openspec init\` or
  \`openspec update\`, and never with \`--scope global\`. Without the dev shell,
  run the CLI as \`bun run openspec\`.`;

// What agents do with the wiki; the `wiki` skill holds the detail.
const wiki = `## Wiki

- \`wiki/\` holds what stays true for months: what the project is, where it
  stands (\`wiki/status.md\`), the repository map, plans and lessons. Read
  \`wiki/llms.txt\` first, then open only the pages the task needs.
- Before calling a task done, update the pages the change makes wrong, then
  run \`bun run wiki:catalog\` and \`bun run wiki:check\` (\`wiki check\`).
- When \`wiki check\` reports a page's sources changed, read
  \`git diff <verified>..HEAD -- <sources>\`, update the page, and only then
  run \`bunx wiki verify <page>\`.
- Propose plans under \`wiki/plans/\`; a person approves them. Record a
  caught mistake in \`wiki/lessons.md\`, ending with the rule it added. The
  \`wiki\` skill says how.`;

// Effect UI ships in `effect`, and so does its guide: `effect`'s AGENTS.md
// links one per topic, matched to the installed version. Bun's isolated
// linker installs `effect` under each app, so each app's copy is named.
const effectUi = (config: ShoemakerConfig) => {
  const guides = Array.map(
    Array.filter(config.apps, (app) => EFFECT_UI_KINDS.includes(app.kind)),
    (app) => `  - \`apps/${app.name}/node_modules/effect/AGENTS.md\``,
  );

  return `## Effect UI

- Effect UI is \`effect/ui\` (\`effect/ui/html\`, \`effect/ui/kit\`, ...),
  inside \`effect\`. Before writing Effect UI code, read "Building user
  interfaces with \`effect/ui\`" in the installed \`effect\`'s AGENTS.md and
  the topic guides it links:
${Array.join(guides, '\n')}

  They match the installed version; docs online and what you remember may
  describe another one.
- \`@effect/ui-native\` and \`@effect/ui-devtools\` release with \`effect\`, at
  its version. Never move one alone: \`bun run shoemaker:sync\` moves the
  family together.`;
};

// Kit Langton's \`effect\` skill says the repo's AGENTS.md wins.
const effectSkill = (
  config: ShoemakerConfig,
) => `## Where this repo differs from the \`effect\` skill

The \`effect\` skill is Kit Langton's, and \`shoemaker sync\` rewrites it.
Where it and this repo disagree, this repo wins:

- Error tags: an error's \`_tag\` is its deterministic key,
  \`package/path/Name\` (\`'acme-api/users/errors/NotFound'\`), not
  \`Module.Name\`. \`bun run lint\` writes it; catch the error by that whole
  string.
- Services: a named class (\`class UserRepo extends Context.Service<UserRepo,
  ...>()(...)\`), with its layers beside it. No \`export * as UserRepo\`
  self-export and no file-local \`Service\` name.
- Configuration: never \`ConfigProvider.fromDotEnv\` or a dotenv file
  (\`.env\`, \`.env.local\`).${
    config.secrets === 'infisical'
      ? ' Values come from the environment the secrets runner fills (Secrets above).'
      : ''
  }
- Lint: \`oxlint.config.ts\` extends \`shoemaker-oxlint-config\`. Ignore the
  pack its \`LINT.md\` describes (\`scripts/lint\`, \`recommended.json\`,
  \`kit-effect/*\`) and its \`edges\` list: entry points are known by file name
  (Effect above).${
    config.testRunner === 'bun'
      ? '\n- Tests: `bun:test`, as Effect above says, not `@effect/vitest`.'
      : ''
  }`;

const agentsMd = (
  config: ShoemakerConfig,
  skills: ReadonlyArray<string>,
) => `# AGENTS.md

This is the canonical instruction file for every coding agent working in this
repository. \`CLAUDE.md\` imports it; do not duplicate rules there.

${region('workflow', workflow(config), '<!--')}

${region('code-style', codeStyle(config), '<!--')}

${region('tooling', tooling(config, skills), '<!--')}
${secretsRegion(config)}${hasOpenspec(config) ? `\n${region('openspec', openspec, '<!--')}\n` : ''}${hasWiki(config) ? `\n${region('wiki', wiki, '<!--')}\n` : ''}${hasEffectUi(config) ? `\n${region('effect-ui', effectUi(config), '<!--')}\n` : ''}${skills.includes('effect') ? `\n${region('effect-skill', effectSkill(config), '<!--')}\n` : ''}
## Project notes

Project-specific rules go here; shoemaker never touches this section.
`;

export const agentFiles: Generator = (ctx) =>
  ctx.config.features.agents
    ? {
        files: [
          managed('AGENTS.md', agentsMd(ctx.config, enabledSkills(ctx))),
          owned('CLAUDE.md', '@AGENTS.md\n'),
        ],
      }
    : {};
