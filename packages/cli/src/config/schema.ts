import { Array, Option, Record, Schema } from 'effect';

import { skillCatalog } from '../generators/skills/catalog.ts';
import { isDependency, isFamilyPackage } from '../versions.ts';

// The wizard answers persisted in a repo's `shoemaker.config.ts`. Everything
// that is "set in stone" (oxlint, oxfmt, jscpd, knip, nix, bun, Effect) is not
// modelled here: it is always generated. Only per-project structural choices
// live in this schema, so `shoemaker sync` can re-render a repo from it.

export const AppKind = Schema.Literals([
  'tanstack-start',
  'effect-ui',
  'expo',
  'effect-ui-native',
  'effect-api',
  'effect-cli',
]);

export type AppKind = typeof AppKind.Type;

// Apps that are Expo projects: the Android toolchain, Metro's install
// settings, the Expo editor extension and Android releases key on these.
// React-only wiring (expo-router, Uniwind, the lint `react` flag) stays on
// `expo`.
export const EXPO_KINDS: ReadonlyArray<AppKind> = ['expo', 'effect-ui-native'];
export const isExpoKind = (kind: AppKind) => EXPO_KINDS.includes(kind);

// Apps on Effect UI.
export const EFFECT_UI_KINDS: ReadonlyArray<AppKind> = [
  'effect-ui',
  'effect-ui-native',
];

// `frontend` is client code shared by the repo's frontends: the API's
// endpoints as Effect atoms, with no React and no UI.
export const PackageKind = Schema.Literals(['library', 'frontend']);

export type PackageKind = typeof PackageKind.Type;

export const TaskRunner = Schema.Literals(['turbo', 'nx']);

export type TaskRunner = typeof TaskRunner.Type;

// What runs the workspaces' tests. `bun` is Bun's built-in runner (`bun
// test`), for a repo whose packages are all libraries; the app kinds'
// starter tests are written for vitest. Absent means vitest.
export const TestRunner = Schema.Literals(['vitest', 'bun']);

export type TestRunner = typeof TestRunner.Type;

// A root check the repo owns: package.json scripts it writes itself, which
// sync adds to the root lint aggregates without owning them. `fix` replaces
// `check` in `lint`; `inputs` key the task's cache, and with none it is
// never cached, since a check that reads the whole tree has no smaller key.
const ScriptName = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?::[a-z0-9-]+)*$/u),
);

export const RootCheck = Schema.Struct({
  check: ScriptName,
  fix: Schema.optionalKey(ScriptName),
  inputs: Schema.String.pipe(Schema.Array, Schema.optionalKey),
});

export type RootCheck = typeof RootCheck.Type;

export const SecretsManager = Schema.Literals(['infisical', 'none']);

export type SecretsManager = typeof SecretsManager.Type;

// Where the root alchemy.run.ts deploys the apps shoemaker scaffolds. `none`
// still generates the Stack, for resources added by hand.
export const DeployTarget = Schema.Literals(['cloudflare', 'aws', 'none']);

export type DeployTarget = typeof DeployTarget.Type;

// Where alchemy keeps deploy state. `local` is the gitignored `.alchemy/`
// folder; the cloud stores are created on first use, even by a plan.
// `postgres` is a database the repo runs, its URL in the stack's secrets.
export const StateStore = Schema.Literals([
  'local',
  'cloudflare',
  'aws',
  'postgres',
]);

export type StateStore = typeof StateStore.Type;

// Alchemy providers the Stack registers, for resources beyond the deployed
// apps (GitHub for repos and Actions secrets, a cloud for resources added by
// hand). The deploy target's provider is always registered; none at all is
// fine too.
// Package order, so generated imports are already sorted.
export const AlchemyProvider = Schema.Literals(['aws', 'cloudflare', 'github']);

export type AlchemyProvider = typeof AlchemyProvider.Type;

export const Ci = Schema.Literals(['github', 'none']);

export type Ci = typeof Ci.Type;

const KebabName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/u));

export const isKebabName = Schema.is(KebabName);

const skillNames: ReadonlySet<string> = new Set(Record.keys(skillCatalog));

// A key filter would drop an unknown name silently, so the record is checked.
const Skills = Schema.Record(Schema.String, Schema.Boolean).check(
  Schema.makeFilter((skills) => {
    const unknown = Array.filter(
      Record.keys(skills),
      (name) => !skillNames.has(name),
    );

    return unknown.length === 0
      ? true
      : `skills: ${Array.join(unknown, ', ')} is not a skill sync writes (${Array.join(Record.keys(skillCatalog), ', ')})`;
  }),
);

// An Android application id (`dev.example.app`).
const AndroidPackage = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/u),
);

export const AndroidRelease = Schema.Struct({
  // The application id. Android only updates an app in place under the same
  // id, so it can never change once people have installed the app.
  package: AndroidPackage,
});

export type AndroidRelease = typeof AndroidRelease.Type;

// effect-ui only. `ssr` (the default) builds a server entry that prerenders the
// paths it lists at build time and renders every other request on the host;
// `spa` renders only in the browser, from index.html.
export const Rendering = Schema.Literals(['ssr', 'spa']);

export type Rendering = typeof Rendering.Type;

// effect-api only. `bun` is a Bun server built by tsdown (also what a
// container runs), `worker` a Cloudflare Worker alone. Unset, the app is a
// Bun server and, when the repo deploys to Cloudflare, a Worker too.
export const ApiRuntime = Schema.Literals(['bun', 'worker']);

export type ApiRuntime = typeof ApiRuntime.Type;

// A bare hostname (`example.com`, `app.example.com`): no scheme, port or path.
const Hostname = Schema.String.check(
  Schema.isPattern(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/u),
);

export const App = Schema.Struct({
  name: KebabName,
  kind: AppKind,
  // tanstack-start only: the effect-api app this site serves at /api. The
  // site then deploys the API too; the API app keeps its standalone server.
  api: Schema.optionalKey(KebabName),
  // expo and effect-ui-native only: every changesets release of the app
  // becomes a GitHub Release carrying a signed APK, the feed Obtainium
  // installs and updates from.
  androidRelease: Schema.optionalKey(AndroidRelease),
  rendering: Schema.optionalKey(Rendering),
  // effect-ui only: where the site is served. Prerendering builds each page's
  // Request.url on this origin, and a Cloudflare deploy binds the domain.
  domain: Schema.optionalKey(Hostname),
  runtime: Schema.optionalKey(ApiRuntime),
});

export type App = typeof App.Type;

export const renderingOf = (app: App) => app.rendering ?? 'ssr';

export const hasEffectUi = (config: { readonly apps: ReadonlyArray<App> }) =>
  Array.some(config.apps, (app) => EFFECT_UI_KINDS.includes(app.kind));

export const Package = Schema.Struct({
  name: KebabName,
  kind: PackageKind,
  // frontend only: the effect-api app whose contract its atoms call.
  api: Schema.optionalKey(KebabName),
});

export type Package = typeof Package.Type;

// A GitHub repository, `owner/name`.
const GitHubRepository = Schema.String.check(
  Schema.isPattern(
    /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/[A-Za-z0-9._-]+$/u,
  ),
);

// A Gitea repository, `owner/name`: its names also allow `_` and `.`.
const GiteaRepository = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9_][A-Za-z0-9._-]*\/[A-Za-z0-9._-]+$/u),
);

// Deploy from GitHub Actions, as alchemy's CI guide does: infra/github.run.ts
// writes the repository's deploy credentials. With `ci: 'github'`, a
// workflow deploys `prod` after CI passes on the default branch, and
// `previews` (default on) also deploys each pull request to its own `pr-<n>`
// stage and destroys it when the pull request closes. Without it, the repo's
// own workflows deploy with those credentials.
// https://alchemy.run/environments/ci/
//
// `forge` is the host whose Actions deploy, GitHub when absent. For `gitea`
// sync only leaves GitHub's files out: the credentials stack
// (infra/gitea.run.ts, on shoemaker-alchemy/gitea) and the deploy workflow
// are the repo's own, so there are no previews to turn off.
export const InfraCi = Schema.Union([
  Schema.Struct({
    forge: Schema.Literal('gitea'),
    repository: GiteaRepository,
  }),
  Schema.Struct({
    forge: Schema.optionalKey(Schema.Literal('github')),
    repository: GitHubRepository,
    previews: Schema.optionalKey(Schema.Boolean),
  }),
]);

export type InfraCi = typeof InfraCi.Type;

export type GitHubCi = Exclude<InfraCi, { readonly forge: 'gitea' }>;

// The Infisical project the stacks read their secrets from (and, with
// `ci`, write the CI identity and Cloudflare credentials to). By slug,
// infra/github.run.ts creates the project at it; a project made by hand is
// named by its UUID, which Infisical.ProjectIdentity and Infisical.Secret
// need, so infra/github.run.ts uses it as is. A UUID is read as one.
const InfisicalProjectId = Schema.String.check(Schema.isUUID());

const InfisicalProject = Schema.Union([
  InfisicalProjectId,
  Schema.String.check(Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)),
]);

export const isInfisicalProjectId = Schema.is(InfisicalProjectId);

// The alchemy profile the `infra:*` scripts deploy with (`--profile`), for
// a machine whose default profile is another account's. Alchemy reads
// ALCHEMY_PROFILE only from the shell, so a .env file can't choose it.
const AlchemyProfile = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u),
);

export const Infra = Schema.Union([
  Schema.Struct({ kind: Schema.Literal('none') }),
  Schema.Struct({
    kind: Schema.Literal('alchemy'),
    deploy: DeployTarget,
    state: StateStore,
    providers: AlchemyProvider.pipe(Schema.Array, Schema.optionalKey),
    infisicalProject: Schema.optionalKey(InfisicalProject),
    profile: Schema.optionalKey(AlchemyProfile),
    // false: the repo runs Alchemy through its own commands, with stages it
    // names itself, so sync writes no infra:dev/plan/deploy/destroy scripts
    // for the fixed dev and prod stages.
    scripts: Schema.optionalKey(Schema.Boolean),
    // true: agents may run Alchemy's dev, plan and deploy without asking
    // first. A destroy still needs the user's permission, and the profile
    // rule still holds.
    agentsMayRun: Schema.optionalKey(Schema.Boolean),
    ci: Schema.optionalKey(InfraCi),
  }),
]);

export type Infra = typeof Infra.Type;

// Whether sync writes the root infra:* scripts.
export const hasInfraScripts = (config: { readonly infra: Infra }) =>
  config.infra.kind === 'alchemy' && config.infra.scripts !== false;

export const Features = Schema.Struct({
  changesets: Schema.Boolean,
  agents: Schema.Boolean,
  vscode: Schema.Boolean,
  // openspec/ and its agent skills, inside the repo. Absent in configs older
  // than the feature, and off there.
  openspec: Schema.optionalKey(Schema.Boolean),
  // With `agents`: the repo's MCP servers and skills live in .rulesync/ and
  // Rulesync publishes them to Claude Code, Antigravity CLI and Codex. Absent
  // in configs older than the feature, and off there, so a repo's native
  // files are reviewed before its first generation.
  agentToolingSync: Schema.optionalKey(Schema.Boolean),
});

export type Features = typeof Features.Type;

// Off when absent, so a repo made before the feature keeps its .mcp.json
// until someone reviews its native files and opts in.
export const hasAgentToolingSync = (config: { readonly features: Features }) =>
  config.features.agents && config.features.agentToolingSync === true;

// The project wiki (shoemaker-wiki): pages in wiki/, checked and built
// locally, or also deployed with the repo's Cloudflare stack.
export const Wiki = Schema.Struct({
  hosting: Schema.Literals(['local', 'cloudflare']),
  // A hosted wiki is behind Cloudflare Access unless 'public'.
  visibility: Schema.optionalKey(Schema.Literals(['private', 'public'])),
  // Served on prod; every other stage at <stage>.<domain>.
  domain: Schema.optionalKey(Hostname),
});

export type Wiki = typeof Wiki.Type;

export const hasWiki = (config: { readonly wiki?: Wiki }) =>
  config.wiki !== undefined;

const ShoemakerConfigFields = Schema.Struct({
  // Repo name (kebab-case). Root package.json `name`.
  name: KebabName,
  // npm scope for workspace packages, without the `@` (e.g. `acme`).
  scope: KebabName,
  description: Schema.String,
  apps: Schema.Array(App),
  packages: Schema.Array(Package),
  taskRunner: TaskRunner,
  testRunner: Schema.optionalKey(TestRunner),
  secrets: SecretsManager,
  infra: Infra,
  ci: Ci,
  features: Features,
  // Globs the repo's linters, formatters and duplicate check skip (oxlint,
  // oxfmt, knip, jscpd), beside the ones shoemaker adds.
  ignore: Schema.String.pipe(Schema.Array, Schema.optionalKey),
  // Root checks the repo owns, run by `lint:check` and `lint` beside shoemaker's.
  checks: RootCheck.pipe(Schema.Array, Schema.optionalKey),
  // Versions the repo pins in place of shoemaker's, by package name: a
  // preview build's URL until its release, say. SHOEMAKER_VERSION_OVERRIDES
  // still wins.
  versions: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  // Agent skills sync writes, by name: false turns off one it writes by
  // default, true turns on one it does not.
  skills: Schema.optionalKey(Skills),
  // Extra nixpkgs attribute names added to the default dev shell.
  nixPackages: Schema.Array(Schema.String),
  // Repo-relative paths shoemaker must never write, even if a generator emits them.
  unmanaged: Schema.Array(Schema.String),
  wiki: Schema.optionalKey(Wiki),
});

// Why `app.api` can't name what it does: a missing app, one that is not an
// effect-api, a host that is not tanstack-start, or an API served twice.
const mountProblem = (config: typeof ShoemakerConfigFields.Type) => {
  const served = new Set<string>();

  for (const app of config.apps) {
    if (app.api === undefined) continue;

    if (app.kind !== 'tanstack-start')
      return `apps.${app.name}.api: only a tanstack-start app can serve an API`;

    const api = Option.getOrUndefined(
      Array.findFirst(config.apps, (other) => other.name === app.api),
    );

    if (api?.kind !== 'effect-api')
      return `apps.${app.name}.api: ${app.api} is not an effect-api app`;

    if (served.has(app.api))
      return `apps.${app.name}.api: ${app.api} is already served by another app`;
    served.add(app.api);
  }

  return undefined;
};

// Each effect-api app gets a `<api>-contract` package, so no other app or
// package may take that name.
const contractProblem = (config: typeof ShoemakerConfigFields.Type) => {
  const taken = new Set([
    ...Array.map(config.apps, (app) => app.name),
    ...Array.map(config.packages, (pkg) => pkg.name),
  ]);

  const clash = Array.findFirst(
    config.apps,
    (app) => app.kind === 'effect-api' && taken.has(`${app.name}-contract`),
  );

  return Option.match(clash, {
    onNone: () => undefined,
    onSome: (app) =>
      `apps.${app.name}: ${app.name}-contract is reserved for its HttpApi contract package`,
  });
};

// Why a package's `api` can't name what it does: a frontend package without
// one, a library with one, a missing or non-effect-api app, or a second
// frontend package for the same API.
const frontendProblem = (config: typeof ShoemakerConfigFields.Type) => {
  const apis = new Set(
    Array.map(
      Array.filter(config.apps, (app) => app.kind === 'effect-api'),
      (app) => app.name,
    ),
  );

  const claimed = new Set<string>();

  for (const pkg of config.packages) {
    if (pkg.kind === 'library') {
      if (pkg.api !== undefined)
        return `packages.${pkg.name}.api: only a frontend package calls an API`;
      continue;
    }

    if (pkg.api === undefined)
      return `packages.${pkg.name}: a frontend package names the effect-api app it calls (api)`;

    if (!apis.has(pkg.api))
      return `packages.${pkg.name}.api: ${pkg.api} is not an effect-api app`;

    if (claimed.has(pkg.api))
      return `packages.${pkg.name}.api: ${pkg.api} already has a frontend package`;
    claimed.add(pkg.api);
  }

  return undefined;
};

// Apps that render UI and so style with Tailwind.
// An effect-ui-native app styles with plain objects, so it is not one.
export const UI_APP_KINDS: ReadonlyArray<AppKind> = [
  'tanstack-start',
  'effect-ui',
  'expo',
];

export const THEME_PACKAGE = 'theme';

// More than one UI app share their design tokens through a `theme` package,
// so web and native read the same colors under the same names.
export const hasTheme = (config: typeof ShoemakerConfigFields.Type) =>
  Array.filter(config.apps, (app) => UI_APP_KINDS.includes(app.kind)).length >
  1;

const themeProblem = (config: typeof ShoemakerConfigFields.Type) =>
  hasTheme(config) &&
  Array.some(
    [...config.apps, ...config.packages],
    (unit) => unit.name === THEME_PACKAGE,
  )
    ? `${THEME_PACKAGE} is reserved for the design tokens the repo's UI apps share`
    : undefined;

// Why an app can't ship Android releases: it is not an Expo project, or the
// repo has no changesets to version it or no GitHub Actions to build it.
const androidReleaseProblem = (config: typeof ShoemakerConfigFields.Type) => {
  for (const app of config.apps) {
    if (app.androidRelease === undefined) continue;

    if (!isExpoKind(app.kind))
      return `apps.${app.name}.androidRelease: only an expo or effect-ui-native app ships Android releases`;

    if (!config.features.changesets)
      return `apps.${app.name}.androidRelease: needs features.changesets, which versions and tags each release`;

    if (config.ci !== 'github')
      return `apps.${app.name}.androidRelease: needs ci: 'github', which builds and publishes each release`;
  }

  return undefined;
};

// Why an app's kind-specific option does not apply: rendering or domain on
// an app that is not effect-ui, runtime on a non-effect-api app, or a Worker-only API that
// nothing deploys as a Worker.
const appOptionProblem = (config: typeof ShoemakerConfigFields.Type) => {
  for (const app of config.apps) {
    if (app.kind !== 'effect-ui') {
      if (app.rendering !== undefined)
        return `apps.${app.name}.rendering: only an effect-ui app chooses how it renders`;

      if (app.domain !== undefined)
        return `apps.${app.name}.domain: only an effect-ui app takes a domain`;
    }

    if (app.runtime === undefined) continue;

    if (app.kind !== 'effect-api')
      return `apps.${app.name}.runtime: only an effect-api app chooses a runtime`;

    if (app.runtime !== 'worker') continue;

    if (config.infra.kind !== 'alchemy' || config.infra.deploy !== 'cloudflare')
      return `apps.${app.name}.runtime: 'worker' needs infra.deploy 'cloudflare'`;

    if (Array.some(config.apps, (site) => site.api === app.name))
      return `apps.${app.name}.runtime: a served API deploys inside its site, so it cannot be a Worker of its own`;
  }

  return undefined;
};

// Why this infra and secrets manager can't deploy from CI, if they can't:
// nothing to deploy, or state only this machine can read.
// `init` asks about a CI deploy only when this is undefined.
export const ciDeployProblem = (infra: Infra, secrets: SecretsManager) => {
  if (infra.kind !== 'alchemy') return 'infra.ci: needs infra.kind alchemy';

  if (infra.deploy === 'none')
    return "infra.ci: needs infra.deploy 'cloudflare' or 'aws'";

  if (infra.state === 'local')
    return 'infra.ci: CI deploys need a remote state store (infra.state cloudflare, aws or postgres); local state lives on one machine';

  if (infra.state === 'postgres' && secrets !== 'infisical')
    return "infra.ci: CI reads the Postgres state URL (STATE_DATABASE_URL) from Infisical, so infra.state 'postgres' with infra.ci needs secrets: 'infisical'";

  return undefined;
};

// oxlint-disable-next-line indirection/no-needless-indirection -- one of the parallel checks ShoemakerConfig lists by name
const infraCiProblem = (config: typeof ShoemakerConfigFields.Type) =>
  config.infra.kind === 'alchemy' && config.infra.ci !== undefined
    ? ciDeployProblem(config.infra, config.secrets)
    : undefined;

// Infisical secrets are loaded through the Alchemy stack's `secrets` list,
// which never opens state. Only what a stack makes needs state every machine
// can read, so a repo that deploys nothing may keep the empty local state.
export const stateAllowsInfisical = (infra: Infra) =>
  infra.kind === 'alchemy' &&
  (infra.state !== 'local' ||
    (infra.deploy === 'none' && infra.ci === undefined));

// The app kinds' starter tests and configs are vitest's, and a frontend
// package comes with an effect-api app.
// oxlint-disable-next-line indirection/no-needless-indirection -- one of the parallel checks ShoemakerConfig lists by name
const testRunnerProblem = (config: typeof ShoemakerConfigFields.Type) =>
  config.testRunner === 'bun' && config.apps.length > 0
    ? `testRunner: 'bun' supports library packages only; ${config.apps[0]?.name} is an app`
    : undefined;

// A pin for a package shoemaker never emits is a typo, and `latest` would
// make the generated output depend on the day it ran.
const versionsProblem = (config: typeof ShoemakerConfigFields.Type) =>
  Option.getOrUndefined(
    Array.findFirst(Record.toEntries(config.versions ?? {}), ([name, spec]) => {
      if (!isDependency(name) && !isFamilyPackage(name))
        return Option.some(`versions.${name}: shoemaker pins no such package`);

      if (spec === '' || spec === 'latest' || spec === '*')
        return Option.some(
          `versions.${name}: pin an exact version, range or URL, not '${spec}'`,
        );

      return Option.none();
    }),
  );

// Each check is one task; a second entry would define it twice.
const checksProblem = (config: typeof ShoemakerConfigFields.Type) => {
  const names = Array.flatMap(config.checks ?? [], (check) =>
    check.fix === undefined ? [check.check] : [check.check, check.fix],
  );

  const twice = Array.findFirst(names, (name, i) => names.indexOf(name) !== i);

  return Option.match(twice, {
    onNone: () => undefined,
    onSome: (name) => `checks: ${name} is named twice`,
  });
};

const secretsProblem = (config: typeof ShoemakerConfigFields.Type) => {
  if (config.secrets !== 'infisical') return undefined;

  if (config.infra.kind !== 'alchemy')
    return "secrets: 'infisical' needs infra.kind 'alchemy' (use deploy: 'none' if the repo deploys nothing)";

  if (!stateAllowsInfisical(config.infra))
    return "secrets: 'infisical' on a repo that deploys needs a remote infra.state ('cloudflare', 'aws' or 'postgres'); local state lives on one machine. Only a repo with deploy: 'none' and no infra.ci may keep local state";

  return undefined;
};

// Why the wiki can't be hosted as asked: a hosted wiki deploys with the
// repo's Cloudflare stack, and a local one has nothing to make private or
// give a domain.
const wikiProblem = (config: typeof ShoemakerConfigFields.Type) => {
  const { wiki } = config;

  if (wiki === undefined) return undefined;

  if (wiki.hosting === 'cloudflare')
    return config.infra.kind === 'alchemy' &&
      config.infra.deploy === 'cloudflare'
      ? undefined
      : "wiki.hosting: 'cloudflare' deploys with the repo's stack, so it needs infra.kind 'alchemy' with deploy 'cloudflare'";

  if (wiki.visibility !== undefined)
    return "wiki.visibility: only a wiki with hosting 'cloudflare' is served to anyone; a local one is only wiki:dev";

  if (wiki.domain !== undefined)
    return "wiki.domain: only a wiki with hosting 'cloudflare' is served at a domain";

  return undefined;
};

export const ShoemakerConfig = ShoemakerConfigFields.check(
  Schema.makeFilter(
    (config) =>
      mountProblem(config) ??
      contractProblem(config) ??
      frontendProblem(config) ??
      androidReleaseProblem(config) ??
      appOptionProblem(config) ??
      themeProblem(config) ??
      infraCiProblem(config) ??
      secretsProblem(config) ??
      testRunnerProblem(config) ??
      versionsProblem(config) ??
      checksProblem(config) ??
      wikiProblem(config) ??
      true,
  ),
);

export type ShoemakerConfig = typeof ShoemakerConfig.Type;

export const defaultConfig = (name: string): ShoemakerConfig => ({
  name,
  scope: name,
  description: '',
  apps: [],
  packages: [],
  taskRunner: 'turbo',
  secrets: 'none',
  infra: { kind: 'none' },
  ci: 'github',
  features: {
    changesets: false,
    agents: true,
    vscode: true,
    openspec: true,
    agentToolingSync: true,
  },
  nixPackages: [],
  unmanaged: [],
});
