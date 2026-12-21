import {
  Array,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Schema,
  String,
} from 'effect';
import {
  Argument,
  CliError,
  Command,
  Flag,
  Prompt,
  TerminalCapabilities,
} from 'effect/cli';

import { CONFIG_PATH } from '../config/load.ts';
import { renderConfigFile } from '../config/render.ts';
import {
  type AlchemyProvider,
  type App,
  type AppKind,
  type Ci,
  type Features,
  type DeployTarget,
  type Infra,
  type InfraCi,
  type Package,
  type SecretsManager,
  type StateStore,
  type Wiki,
  ciDeployProblem,
  ShoemakerConfig,
  defaultConfig,
  hasAgentToolingSync,
  stateAllowsInfisical,
} from '../config/schema.ts';
import { applyPlan, writeFile, writeLock } from '../engine/apply.ts';
import { cliVersion } from '../engine/meta.ts';
import { makePlan, nextLock } from '../engine/plan.ts';
import { runCapture, runInherit } from '../engine/process.ts';
import { makeRepo } from '../engine/repo-live.ts';
import { renderSummary } from '../engine/report.ts';
import { appKinds, renderFiles } from '../engine/sync.ts';
import { PROVIDERS } from '../generators/infra/target.ts';
import { fail, style } from './shared.ts';

export const APP_KINDS: ReadonlyArray<AppKind> = [
  'tanstack-start',
  'effect-ui',
  'expo',
  'effect-ui-native',
  'effect-api',
  'effect-cli',
];

export const APP_DESCRIPTIONS: Readonly<Record<AppKind, string>> = {
  'tanstack-start': 'TanStack Start web app',
  'effect-ui': 'Effect UI web app',
  expo: 'Expo mobile app (React)',
  'effect-ui-native': 'Effect UI mobile app',
  'effect-api': 'Effect HTTP API',
  'effect-cli': 'Effect CLI',
};

export const DEFAULT_APP_NAME: Readonly<Record<AppKind, string>> = {
  'tanstack-start': 'web',
  'effect-ui': 'site',
  expo: 'mobile',
  'effect-ui-native': 'mobile',
  'effect-api': 'api',
  'effect-cli': 'cli',
};

const DEPLOY_TARGETS: ReadonlyArray<DeployTarget> = [
  'cloudflare',
  'aws',
  'none',
];

const STATE_STORES: ReadonlyArray<StateStore> = [
  'local',
  'cloudflare',
  'aws',
  'postgres',
];

const EXTRAS = ['changesets', 'agents', 'vscode', 'openspec'] as const;
const KEBAB = /^[a-z][a-z0-9-]*$/u;

const isAppKind = (value: string): value is AppKind =>
  Array.some(APP_KINDS, (kind) => kind === value);

const isDeployTarget = (value: string): value is DeployTarget =>
  Array.some(DEPLOY_TARGETS, (target) => target === value);

const isStateStore = (value: string): value is StateStore =>
  Array.some(STATE_STORES, (store) => store === value);

const isProvider = (value: string): value is AlchemyProvider =>
  Array.some(PROVIDERS, (provider) => provider === value);

const invalid = (option: string, value: string, expected: string) =>
  CliError.InvalidValue.make({ option, value, expected, kind: 'flag' });

const splitList = (value: string) =>
  String.trim(value) === '' || String.trim(value) === 'none'
    ? []
    : Array.filter(
        Array.map(String.split(value, ','), (item) => String.trim(item)),
        (item) => item !== '',
      );

const unused = (base: string, used: ReadonlySet<string>) => {
  let candidate = base;
  let n = 2;

  while (used.has(candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }

  return candidate;
};

// The first app of a kind gets the kind's default name; repeats get `-2`, ...
export const nameApps = (
  requested: ReadonlyArray<{ readonly kind: AppKind; readonly name?: string }>,
  taken: ReadonlyArray<string> = [],
): ReadonlyArray<App> => {
  const used = new Set(taken);

  return Array.map(requested, ({ kind, name }) => {
    // An explicit name is kept as is; a clash is reported by the caller.
    const candidate = name ?? unused(DEFAULT_APP_NAME[kind], used);
    used.add(candidate);

    return { kind, name: candidate };
  });
};

// The first TanStack Start app serves the first effect-api app at /api: one
// origin and one deployment, so that is the default whenever both exist.
const firstSiteAndApi = (apps: ReadonlyArray<App>) => {
  const site = Array.findFirst(apps, (app) => app.kind === 'tanstack-start');
  const api = Array.findFirst(apps, (app) => app.kind === 'effect-api');

  return Option.isSome(site) && Option.isSome(api)
    ? { site: site.value, api: api.value }
    : undefined;
};

const serveApi = (apps: ReadonlyArray<App>, serve: boolean) => {
  const pair = firstSiteAndApi(apps);

  return Array.map(apps, ({ api: _served, ...app }): App =>
    serve && pair !== undefined && app.name === pair.site.name
      ? { ...app, api: pair.api.name }
      : app,
  );
};

// What the apps question answers: the apps, and whether an API a site serves
// also gets a frontend package of client atoms.
interface AppsAnswer {
  readonly apps: ReadonlyArray<App>;
  readonly frontend: boolean;
}

// The frontend package for the API a site serves, named `frontend` unless
// that is taken.
const frontendPackages = (
  apps: ReadonlyArray<App>,
  packages: ReadonlyArray<Package>,
): ReadonlyArray<Package> =>
  Option.match(
    Array.findFirst(apps, (app) =>
      app.kind === 'tanstack-start' && app.api !== undefined
        ? Option.some(app.api)
        : Option.none(),
    ),
    {
      onNone: () => [],
      onSome: (api) => [
        {
          name: unused(
            'frontend',
            new Set([
              ...Array.map(apps, (app) => app.name),
              ...Array.map(packages, (pkg) => pkg.name),
            ]),
          ),
          kind: 'frontend',
          api,
        },
      ],
    },
  );

const kebab = (label: string, allowBlank: boolean) => (value: string) =>
  (allowBlank && value === '') || KEBAB.test(value)
    ? Effect.succeed(value)
    : Effect.fail(`${label} must be kebab-case (a-z, 0-9, -)`);

// `--apps tanstack-start,effect-api:server`
const parseApps = (value: string) =>
  Effect.forEach(
    splitList(value),
    (entry) => {
      const [kind, name] = String.split(entry, ':');

      return isAppKind(kind) && (name === undefined || KEBAB.test(name))
        ? Effect.succeed(name === undefined ? { kind } : { kind, name })
        : Effect.fail(
            invalid(
              'apps',
              entry,
              `<kind>[:<name>], kind one of ${Array.join(APP_KINDS, ', ')}`,
            ),
          );
    },
    { concurrency: 1 },
  ).pipe(
    Effect.map((requested): AppsAnswer => ({
      apps: serveApi(nameApps(requested), true),
      frontend: true,
    })),
  );

const toPackages = (names: ReadonlyArray<string>): ReadonlyArray<Package> =>
  Array.map(names, (name) => ({ name, kind: 'library' }));

const parseLibraries = (value: string) => {
  const names = splitList(value);

  return Option.match(
    Array.findFirst(names, (name) => !KEBAB.test(name)),
    {
      onNone: () => Effect.succeed(toPackages(names)),
      onSome: (bad) =>
        Effect.fail(invalid('libraries', bad, 'kebab-case package names')),
    },
  );
};

const INFRA_SYNTAX = `none | alchemy[:<deploy>[:<state>]], deploy one of ${Array.join(DEPLOY_TARGETS, ', ')}, state one of ${Array.join(STATE_STORES, ', ')}`;

// `--infra none`, `--infra alchemy` (cloudflare, local state) or
// `--infra alchemy:aws:aws`.
const parseInfra = (value: string) => {
  const [kind, deploy = 'cloudflare', state = 'local', ...rest] = String.split(
    value,
    ':',
  );

  if (value === 'none') return Effect.succeed<Infra>({ kind: 'none' });

  return kind === 'alchemy' &&
    rest.length === 0 &&
    isDeployTarget(deploy) &&
    isStateStore(state)
    ? Effect.succeed<Infra>({ kind: 'alchemy', deploy, state })
    : Effect.fail(invalid('infra', value, INFRA_SYNTAX));
};

const WIKI_SYNTAX = 'none | local | cloudflare[:private|public]';

// `--wiki local`, `--wiki cloudflare` (private) or `--wiki cloudflare:public`;
// `none` for no wiki.
const parseWiki = (value: string) => {
  const [hosting, visibility = 'private', ...rest] = String.split(value, ':');

  if (value === 'none') return Effect.succeed(Option.none<Wiki>());

  if (value === 'local') return Effect.succeedSome<Wiki>({ hosting: 'local' });

  return hosting === 'cloudflare' &&
    rest.length === 0 &&
    (visibility === 'private' || visibility === 'public')
    ? Effect.succeedSome<Wiki>(
        visibility === 'public'
          ? { hosting: 'cloudflare', visibility }
          : { hosting: 'cloudflare' },
      )
    : Effect.fail(invalid('wiki', value, WIKI_SYNTAX));
};

// What the wizard offers for the wiki: hosting on Cloudflare only where the
// repo's stack deploys there.
export const wikiChoices = (infra: Infra) => [
  { title: 'none', value: Option.none<Wiki>() },
  {
    title: 'local',
    value: Option.some<Wiki>({ hosting: 'local' }),
    description: 'wiki/ pages, served by wiki:dev and built by wiki:build',
  },
  ...(infra.kind === 'alchemy' && infra.deploy === 'cloudflare'
    ? [
        {
          title: 'Cloudflare, private',
          value: Option.some<Wiki>({ hosting: 'cloudflare' }),
          description:
            'deployed with the stack, behind Cloudflare Access (WIKI_ALLOWED_EMAILS)',
        },
        {
          title: 'Cloudflare, public',
          value: Option.some<Wiki>({
            hosting: 'cloudflare',
            visibility: 'public',
          }),
          description: 'deployed with the stack, open to anyone',
        },
      ]
    : []),
];

// `--alchemy-providers github` or `cloudflare,github`; `none` for an empty list.
const parseProviders = (value: string) => {
  const names = Array.filter(splitList(value), (name) => name !== 'none');

  return Option.match(
    Array.findFirst(names, (name) => !isProvider(name)),
    {
      onNone: () =>
        Effect.succeed(Array.filter(PROVIDERS, (p) => names.includes(p))),
      onSome: (bad) =>
        Effect.fail(
          invalid(
            'alchemy-providers',
            bad,
            `${Array.join(PROVIDERS, ', ')} or none`,
          ),
        ),
    },
  );
};

const toFeatures = (extras: ReadonlyArray<string>): Features => ({
  changesets: extras.includes('changesets'),
  agents: extras.includes('agents'),
  vscode: extras.includes('vscode'),
  openspec: extras.includes('openspec'),
  // A new repo's agents get one set of MCP servers and skills.
  agentToolingSync: extras.includes('agents'),
});

const parseExtras = (value: string) => {
  const extras = splitList(value);

  return Option.match(
    Array.findFirst(extras, (extra) => !Array.some(EXTRAS, (e) => e === extra)),
    {
      onNone: () => Effect.succeed(toFeatures(extras)),
      onSome: (bad) =>
        Effect.fail(
          invalid('extras', bad, `${Array.join(EXTRAS, ', ')} or none`),
        ),
    },
  );
};

// Asked only when a site serves an API.
const frontendPrompt = (apps: ReadonlyArray<App>) => {
  const site = Array.findFirst(
    apps,
    (app) => app.kind === 'tanstack-start' && app.api !== undefined,
  );

  return Option.match(site, {
    onNone: () => Prompt.succeed<AppsAnswer>({ apps, frontend: false }),
    onSome: (served) =>
      Prompt.Confirm({
        message: `Share the ${served.api ?? ''} API's client atoms in packages/frontend? (${served.name}'s loaders start them; any other frontend reads the same atoms)`,
        initial: true,
      }).pipe(Prompt.map((frontend): AppsAnswer => ({ apps, frontend }))),
  });
};

// Asked only when there is a site and an API to pair.
const servePrompt = (apps: ReadonlyArray<App>) => {
  const pair = firstSiteAndApi(apps);

  return pair === undefined
    ? Prompt.succeed<AppsAnswer>({ apps, frontend: false })
    : Prompt.Confirm({
        message: `Serve the ${pair.api.name} API from the ${pair.site.name} app at /api? (one origin, one deployment)`,
        initial: true,
      }).pipe(
        Prompt.map((serve) => serveApi(apps, serve)),
        Prompt.flatMap(frontendPrompt),
      );
};

const appsPrompt = Prompt.MultiSelect({
  message: 'Apps',
  choices: Array.map(APP_KINDS, (kind) => ({
    title: kind,
    value: kind,
    description: APP_DESCRIPTIONS[kind],
  })),
}).pipe(
  Prompt.flatMap((kinds) =>
    kinds.length === 0
      ? Prompt.succeed<AppsAnswer>({ apps: [], frontend: false })
      : Prompt.all(
          Array.map(nameApps(Array.map(kinds, (kind) => ({ kind }))), (app) =>
            Prompt.String({
              message: `Name for the ${app.kind} app`,
              default: app.name,
              validate: kebab('App name', false),
            }).pipe(Prompt.map((name): App => ({ kind: app.kind, name }))),
          ),
        ).pipe(Prompt.flatMap(servePrompt)),
  ),
);

const infraPrompt = Prompt.Select({
  message: 'Infra',
  choices: [
    { title: 'none', value: 'none' as const },
    { title: 'alchemy', value: 'alchemy' as const },
  ],
}).pipe(
  Prompt.flatMap((kind) =>
    kind === 'none'
      ? Prompt.succeed<Infra>({ kind: 'none' })
      : Prompt.MultiSelect({
          message: 'Alchemy providers (none is fine)',
          choices: [
            {
              title: 'Cloudflare',
              value: 'cloudflare' as const,
              description: 'Workers, sites, R2, D1, ...',
            },
            {
              title: 'AWS',
              value: 'aws' as const,
              description: 'Lambda, S3, sites, ...',
            },
            {
              title: 'GitHub',
              value: 'github' as const,
              description: 'repos, Actions secrets and variables',
            },
          ],
        }).pipe(Prompt.flatMap(alchemyPrompt)),
  ),
);

const DEPLOY_CHOICES = [
  { title: 'Cloudflare', value: 'cloudflare' as const },
  { title: 'AWS', value: 'aws' as const },
];

// Apps deploy to one of the chosen clouds, so the question only comes up
// when there is one.
const alchemyPrompt = (picked: ReadonlyArray<AlchemyProvider>) => {
  const providers = Array.filter(PROVIDERS, (p) => picked.includes(p));

  const clouds = Array.filter(DEPLOY_CHOICES, (choice) =>
    providers.includes(choice.value),
  );

  return Prompt.all([
    clouds.length === 0
      ? Prompt.succeed<DeployTarget>('none')
      : Prompt.Select<DeployTarget>({
          message: 'Deploy apps to',
          choices: [
            ...clouds,
            {
              title: 'nowhere yet',
              value: 'none',
              description: 'add resources to alchemy.run.ts by hand',
            },
          ],
        }),
    Prompt.Select({
      message: 'Alchemy state store',
      choices: [
        {
          title: 'local',
          value: 'local' as const,
          description:
            '.alchemy/, gitignored; nothing created remotely. Enough for a repo that deploys nothing and only loads secrets',
        },
        {
          title: 'Cloudflare',
          value: 'cloudflare' as const,
          description: 'shared; a state Worker is created on first use',
        },
        {
          title: 'AWS',
          value: 'aws' as const,
          description: 'shared; a DynamoDB table is created on first use',
        },
        {
          title: 'Postgres',
          value: 'postgres' as const,
          description:
            'shared; a database you run, its URL (STATE_DATABASE_URL) in your secrets',
        },
      ],
    }),
  ]).pipe(
    Prompt.map(([deploy, state]): Infra => ({
      kind: 'alchemy',
      deploy,
      state,
      providers,
    })),
  );
};

// effect 4.0.6's withFallbackPrompt prompts even without a TTY, so gate it on
// TerminalCapabilities (which `--yes` switches off): failing with
// MissingOption lets the trailing Flag.optional fall back to the default.
const ask = <A>(option: string, prompt: Prompt.Prompt<A>) =>
  Effect.gen(function* () {
    const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities;

    if (!canPrompt) return yield* CliError.MissingOption.make({ option });

    return prompt;
  });

const fallback = <B>(option: string, prompt: Prompt.Prompt<B>) =>
  Flag.withFallbackPrompt(ask(option, prompt));

const defaults = defaultConfig('repo');

// The profile a new alchemy repo deploys with unless told otherwise: the
// one that keeps side projects on their own accounts.
const DEFAULT_PROFILE = 'personal';

// Each answer is a flag that falls back to a prompt, and to the default when
// prompting is off (`--yes`, or no TTY). Struct order is prompt order.
const config = {
  directory: Argument.String('directory').pipe(
    Argument.withDescription('Where to create the repo'),
    Argument.withDefault('.'),
  ),
  name: Flag.String('name').pipe(
    Flag.withDescription('Repo name, kebab-case (default: directory name)'),
    fallback(
      'name',
      Prompt.String({
        message: 'Repo name (blank: directory name)',
        validate: kebab('Repo name', true),
      }),
    ),
    Flag.optional,
  ),
  scope: Flag.String('scope').pipe(
    Flag.withDescription(
      'npm scope for workspace packages, without @ (default: name)',
    ),
    fallback(
      'scope',
      Prompt.String({
        message: 'npm scope without @ (blank: repo name)',
        validate: kebab('Scope', true),
      }),
    ),
    Flag.optional,
  ),
  description: Flag.String('description').pipe(
    Flag.withDescription('Root package.json description'),
    fallback('description', Prompt.String({ message: 'Description' })),
    Flag.optional,
  ),
  apps: Flag.String('apps').pipe(
    Flag.withDescription(
      `Comma list of <kind>[:<name>] (${Array.join(APP_KINDS, ', ')}), or none`,
    ),
    Flag.mapEffect(parseApps),
    fallback('apps', appsPrompt),
    Flag.optional,
  ),
  libraries: Flag.String('libraries').pipe(
    Flag.withDescription(
      'Comma list of library packages under packages/, or none',
    ),
    Flag.mapEffect(parseLibraries),
    fallback(
      'libraries',
      Prompt.String({
        message: 'Libraries under packages/ (comma separated, blank for none)',
      }).pipe(Prompt.map((value) => toPackages(splitList(value)))),
    ),
    Flag.optional,
  ),
  taskRunner: Flag.Literals('task-runner', ['turbo', 'nx']).pipe(
    Flag.withDescription('Task runner (default: turbo)'),
    fallback(
      'task-runner',
      Prompt.Select({
        message: 'Task runner',
        choices: [
          { title: 'turbo', value: 'turbo' as const },
          { title: 'nx', value: 'nx' as const },
        ],
      }),
    ),
    Flag.optional,
  ),
  secrets: Flag.Literals('secrets', ['infisical', 'none']).pipe(
    Flag.withDescription(
      "Secrets backend: infisical (requires alchemy with remote state, or local state and deploy 'none') or none (default: infisical where alchemy allows it, otherwise none)",
    ),
    Flag.optional,
  ),
  infra: Flag.String('infra').pipe(
    Flag.withDescription(
      'none | alchemy[:<cloudflare|aws|none>[:<local|cloudflare|aws|postgres>]] (default: none; alchemy alone is cloudflare with local state)',
    ),
    Flag.mapEffect(parseInfra),
    fallback('infra', infraPrompt),
    Flag.optional,
  ),
  alchemyProviders: Flag.String('alchemy-providers').pipe(
    Flag.withDescription(
      `Comma list of extra alchemy providers (${Array.join(PROVIDERS, ', ')}), or none; the deploy target's is always included`,
    ),
    Flag.mapEffect(parseProviders),
    Flag.optional,
  ),
  alchemyProfile: Flag.String('alchemy-profile').pipe(
    Flag.withDescription(
      `The alchemy profile this repo deploys with; its stacks refuse any other (default: ${DEFAULT_PROFILE}). Asked when infra is alchemy`,
    ),
    Flag.optional,
  ),
  ci: Flag.Literals('ci', ['github', 'none']).pipe(
    Flag.withDescription('CI provider (default: github)'),
    fallback(
      'ci',
      Prompt.Select({
        message: 'CI',
        choices: [
          { title: 'GitHub Actions', value: 'github' as const },
          { title: 'none', value: 'none' as const },
        ],
      }),
    ),
    Flag.optional,
  ),
  ciDeploy: Flag.String('ci-deploy').pipe(
    Flag.withDescription(
      "owner/name: deploy from GitHub Actions as alchemy's CI guide does (infra/github.run.ts, plus a deploy workflow with --ci github), or none. Asked when infra allows it. See --ci-forge for Gitea",
    ),
    Flag.optional,
  ),
  ciForge: Flag.Literals('ci-forge', ['github', 'gitea']).pipe(
    Flag.withDescription(
      'With --ci-deploy, the host of the repository (default: github). gitea writes no GitHub files; the credentials stack and deploy workflow are yours to write',
    ),
    Flag.withDefault('github' as const),
  ),
  infisicalProject: Flag.String('infisical-project').pipe(
    Flag.withDescription(
      "Slug of the Infisical project the alchemy stacks read secrets from, which infra/github.run.ts creates (or a hand-made project's UUID). Asked when secrets is infisical",
    ),
    Flag.optional,
  ),
  previews: Flag.Boolean('previews').pipe(
    Flag.withDescription(
      'With --ci-deploy, deploy each pull request to its own pr-<n> stage (--no-previews for prod only)',
    ),
    Flag.withDefault(true),
  ),
  wiki: Flag.String('wiki').pipe(
    Flag.withDescription(
      `Project wiki in wiki/: ${WIKI_SYNTAX} (default: none). cloudflare deploys it with the stack and needs --infra alchemy:cloudflare`,
    ),
    Flag.mapEffect(parseWiki),
    Flag.optional,
  ),
  extras: Flag.String('extras').pipe(
    Flag.withDescription(
      'Comma list of changesets, agents, vscode, openspec, or none (default: agents,vscode,openspec)',
    ),
    Flag.mapEffect(parseExtras),
    fallback(
      'extras',
      Prompt.MultiSelect({
        message: 'Extras',
        choices: Array.map(EXTRAS, (extra) => ({
          title: extra,
          value: extra,
          selected: defaults.features[extra] === true,
        })),
      }).pipe(Prompt.map(toFeatures)),
    ),
    Flag.optional,
  ),
  nixPackages: Flag.String('nix-packages').pipe(
    Flag.withDescription(
      'Comma list of extra nixpkgs attributes for the dev shell',
    ),
    Flag.map(splitList),
    Flag.optional,
  ),
  unmanaged: Flag.String('unmanaged').pipe(
    Flag.withDescription('Comma list of paths shoemaker must never write'),
    Flag.map(splitList),
    Flag.optional,
  ),
  yes: Flag.Boolean('yes').pipe(
    Flag.withAlias('y'),
    Flag.withDescription('Never prompt: use defaults for anything not passed'),
    Flag.withDefault(false),
  ),
  force: Flag.Boolean('force').pipe(
    Flag.withDescription('Write into a non-empty directory, overwriting files'),
    Flag.withDefault(false),
  ),
  serveApi: Flag.Boolean('serve-api').pipe(
    Flag.withDescription(
      'Serve the first effect-api app from the first tanstack-start app at /api (--no-serve-api to keep them apart)',
    ),
    Flag.withDefault(true),
  ),
  frontend: Flag.Boolean('frontend').pipe(
    Flag.withDescription(
      'Give the API a site serves a packages/frontend of client atoms (--no-frontend to skip)',
    ),
    Flag.withDefault(true),
  ),
  git: Flag.Boolean('git').pipe(
    Flag.withDescription(
      'Run git init and commit the generated files as "init via shoemaker" (--no-git to skip)',
    ),
    Flag.withDefault(true),
  ),
} as const;

type InitInput = Command.Command.Config.Infer<typeof config>;

const blankToNone = (value: Option.Option<string>) =>
  Option.filter(value, (v) => String.trim(v) !== '');

const toKebab = (value: string) =>
  String.replaceAll(
    /^[^a-z]+|-+$/gu,
    '',
  )(String.replaceAll(/[^a-z0-9-]+/gu, '-')(String.toLowerCase(value)));

// `--alchemy-providers` adds to whatever `--infra` or the prompt chose.
const withProviders = (
  infra: Infra,
  extra: Option.Option<ReadonlyArray<AlchemyProvider>>,
) =>
  Option.match(extra, {
    onNone: () => Effect.succeed(infra),
    onSome: (providers) =>
      infra.kind === 'alchemy'
        ? Effect.succeed<Infra>({
            ...infra,
            providers: Array.filter(
              PROVIDERS,
              (p) =>
                providers.includes(p) || (infra.providers ?? []).includes(p),
            ),
          })
        : fail('--alchemy-providers needs --infra alchemy'),
  });

const withCiDeploy = Effect.fnUntraced(function* (
  input: InitInput,
  infra: Infra,
  ci: Ci,
  secrets: SecretsManager,
  root: string,
) {
  const answer = yield* ciDeployAnswer(input, infra, ci, secrets, root);

  return answer === undefined || infra.kind !== 'alchemy'
    ? infra
    : { ...infra, ci: answer };
});

// `--secrets` wins; otherwise asked only after alchemy with state that
// allows it (remote, or local in a repo that deploys nothing). Without a
// prompt it is `infisical` with remote state and `none` otherwise, so
// `--yes` with local state adds no backend nobody asked for.
const withSecretsAnswer = Effect.fnUntraced(function* (
  input: InitInput,
  infra: Infra,
) {
  if (Option.isSome(input.secrets)) return input.secrets.value;

  if (!stateAllowsInfisical(infra)) return 'none' as const;
  const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities;

  if (!canPrompt) {
    return infra.kind === 'alchemy' && infra.state === 'local'
      ? ('none' as const)
      : ('infisical' as const);
  }

  return yield* Prompt.run(
    Prompt.Select({
      message: 'Secrets',
      choices: [
        {
          title: 'infisical',
          value: 'infisical' as const,
          description:
            'Alchemy loads Infisical secrets for deploys and alchemy-shell',
        },
        { title: 'none', value: 'none' as const },
      ],
    }),
  ).pipe(Effect.catchTag('QuitError', () => fail('Cancelled')));
});

// `--wiki` wins; otherwise asked when prompting is on, after infra, which
// decides whether Cloudflare hosting is offered. Without a prompt, no wiki.
const withWikiAnswer = Effect.fnUntraced(function* (
  input: InitInput,
  infra: Infra,
) {
  if (Option.isSome(input.wiki)) return input.wiki.value;
  const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities;

  if (!canPrompt) return Option.none<Wiki>();

  return yield* Prompt.run(
    Prompt.Select({ message: 'Project wiki', choices: wikiChoices(infra) }),
  ).pipe(Effect.catchTag('QuitError', () => fail('Cancelled')));
});

// `--alchemy-profile` wins; otherwise asked when alchemy is on and prompting
// is, and otherwise the default. Blank leaves alchemy's own default profile,
// which doctor reports.
const withAlchemyProfile = Effect.fnUntraced(function* (
  input: InitInput,
  infra: Infra,
) {
  if (infra.kind !== 'alchemy') return infra;
  const flagged = Option.map(input.alchemyProfile, String.trim);
  const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities;

  const prompted =
    Option.isNone(flagged) && canPrompt
      ? yield* Prompt.run(
          Prompt.String({
            message:
              "Alchemy profile this repo deploys with; its stacks refuse any other (blank for alchemy's default)",
            default: DEFAULT_PROFILE,
          }),
        ).pipe(Effect.catchTag('QuitError', () => fail('Cancelled')))
      : DEFAULT_PROFILE;

  const answer = Option.getOrElse(flagged, () => String.trim(prompted));

  return answer === '' ? infra : { ...infra, profile: answer };
});

// `--infisical-project` wins; otherwise asked when alchemy and a secrets
// manager are on and prompting is, offering the repo's name as the slug.
// Blank leaves it for later (doctor says so).
const withInfisicalProject = Effect.fnUntraced(function* (
  input: InitInput,
  infra: Infra,
  secrets: SecretsManager,
  name: string,
) {
  if (infra.kind !== 'alchemy' || secrets !== 'infisical') return infra;
  const flagged = Option.map(input.infisicalProject, String.trim);
  const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities;

  const prompted =
    Option.isNone(flagged) && canPrompt
      ? yield* Prompt.run(
          Prompt.String({
            message:
              "Infisical project slug for the alchemy stacks; with a GitHub deploy, infra/github.run.ts creates it (or a hand-made project's UUID; blank to set later)",
            default: name,
          }),
        ).pipe(Effect.catchTag('QuitError', () => fail('Cancelled')))
      : '';

  const answer = Option.getOrElse(flagged, () => String.trim(prompted));

  return answer === '' ? infra : { ...infra, infisicalProject: answer };
});

// The host and `owner/name` of a git remote (ssh or https), the repository a
// CI deploy writes its credentials to.
const GIT_REMOTE =
  /^(?:[a-z+]+:\/\/)?(?:[^@/\s]+@)?([^:/\s]+)(?::\d+)?[:/](?:.*\/)?([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/u;

const NO_DEPLOY = {
  title: 'no',
  value: 'none' as const,
  description: 'deploy from a workstation',
};

const GITHUB_DEPLOY = {
  title: 'GitHub Actions',
  value: 'github' as const,
  description: 'alchemy CI: credentials stack + deploy workflow',
};

const GITEA_DEPLOY = {
  title: 'Gitea Actions',
  value: 'gitea' as const,
  description: 'you write the credentials stack and workflow',
};

// The first choice is the likeliest: the remote's host, else the CI answer.
export const deployChoices = (remote: string, ci: Ci) => {
  const host = GIT_REMOTE.exec(String.trim(remote))?.[1];

  if (host === undefined)
    return ci === 'github'
      ? [GITHUB_DEPLOY, GITEA_DEPLOY, NO_DEPLOY]
      : [NO_DEPLOY, GITHUB_DEPLOY, GITEA_DEPLOY];

  return host === 'github.com'
    ? [GITHUB_DEPLOY, NO_DEPLOY, GITEA_DEPLOY]
    : [GITEA_DEPLOY, NO_DEPLOY, GITHUB_DEPLOY];
};

export const remoteRepository = (remote: string) =>
  GIT_REMOTE.exec(String.trim(remote))?.[2] ?? '';

const ciDeployPrompt = (remote: string, ci: Ci) =>
  Prompt.Select({
    message: 'Deploy from CI?',
    choices: deployChoices(remote, ci),
  }).pipe(
    Prompt.flatMap((forge) => {
      if (forge === 'none')
        return Prompt.succeed<InfraCi | undefined>(undefined);

      const repository = Prompt.String({
        message: `${forge === 'gitea' ? 'Gitea' : 'GitHub'} repository (owner/name)`,
        default: remoteRepository(remote),
      });

      return forge === 'gitea'
        ? repository.pipe(
            Prompt.map((repo): InfraCi | undefined => ({
              forge,
              repository: String.trim(repo),
            })),
          )
        : Prompt.all([
            repository,
            Prompt.Confirm({
              message: 'Deploy a preview stage per pull request?',
              initial: true,
            }),
          ]).pipe(
            Prompt.map(([repo, previews]): InfraCi | undefined => {
              const repository = String.trim(repo);

              return previews
                ? { repository }
                : { repository, previews: false };
            }),
          );
    }),
  );

// `--ci-deploy` wins; otherwise the question comes up only when infra allows
// a CI deploy and prompting is on.
const ciDeployAnswer = Effect.fnUntraced(function* (
  input: InitInput,
  infra: Infra,
  ci: Ci,
  secrets: SecretsManager,
  root: string,
) {
  const flagged = Option.map(input.ciDeploy, String.trim);

  if (Option.isSome(flagged)) {
    if (flagged.value === 'none') return undefined;

    if (infra.kind !== 'alchemy')
      return yield* fail('--ci-deploy needs --infra alchemy');

    if (input.ciForge === 'gitea')
      return { forge: input.ciForge, repository: flagged.value };

    return input.previews
      ? { repository: flagged.value }
      : { repository: flagged.value, previews: false };
  }

  if (input.ciForge === 'gitea')
    return yield* fail('--ci-forge gitea needs --ci-deploy owner/name');
  const { canPrompt } = yield* TerminalCapabilities.TerminalCapabilities;

  if (!canPrompt || ciDeployProblem(infra, secrets) !== undefined)
    return undefined;

  const { code, stdout } = yield* runCapture(
    'git',
    ['remote', 'get-url', 'origin'],
    root,
  );

  return yield* Prompt.run(ciDeployPrompt(code === 0 ? stdout : '', ci)).pipe(
    Effect.catchTag('QuitError', () => fail('Cancelled')),
  );
});

export const runInit = Effect.fnUntraced(function* (input: InitInput) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const s = yield* style;
  const root = path.resolve(input.directory);

  if ((yield* fs.exists(root)) && !input.force) {
    const rootEntries = yield* fs.readDirectory(root);
    const entries = Array.filter(rootEntries, (entry) => entry !== '.git');

    if (entries.length > 0) {
      return yield* fail(
        `${root} is not empty. Use \`shoemaker adopt\` for an existing repo, or pass --force.`,
      );
    }
  }

  const name = input.name.pipe(
    blankToNone,
    Option.getOrElse(() => toKebab(path.basename(root))),
  );

  const answer = Option.getOrElse(input.apps, (): AppsAnswer => ({
    apps: defaults.apps,
    frontend: false,
  }));

  const apps = input.serveApi ? answer.apps : serveApi(answer.apps, false);
  const libraries = Option.getOrElse(input.libraries, () => defaults.packages);

  const chosen = yield* withProviders(
    Option.getOrElse(input.infra, () => defaults.infra),
    input.alchemyProviders,
  );

  const infra = yield* withAlchemyProfile(input, chosen);
  const ci = Option.getOrElse(input.ci, () => defaults.ci);
  const secrets = yield* withSecretsAnswer(input, infra);
  const withProject = yield* withInfisicalProject(input, infra, secrets, name);
  const wiki = yield* withWikiAnswer(input, infra);

  const draft = {
    name,
    scope: input.scope.pipe(
      blankToNone,
      Option.getOrElse(() => name),
    ),
    description: Option.getOrElse(
      input.description,
      () => defaults.description,
    ),
    apps,
    packages:
      input.frontend && answer.frontend
        ? [...libraries, ...frontendPackages(apps, libraries)]
        : libraries,
    taskRunner: Option.getOrElse(input.taskRunner, () => defaults.taskRunner),
    secrets,
    infra: yield* withCiDeploy(input, withProject, ci, secrets, root),
    ci,
    features: Option.getOrElse(input.extras, () => defaults.features),
    nixPackages: Option.getOrElse(
      input.nixPackages,
      () => defaults.nixPackages,
    ),
    unmanaged: Option.getOrElse(input.unmanaged, () => defaults.unmanaged),
    ...Option.match(wiki, {
      onNone: () => ({}),
      onSome: (value) => ({ wiki: value }),
    }),
  };

  const shoemakerConfig = yield* Schema.decodeEffect(ShoemakerConfig)(
    draft,
  ).pipe(Effect.catch((error) => fail(`Invalid answers:\n${error.message}`)));

  const files = yield* renderFiles(shoemakerConfig);
  yield* fs.makeDirectory(root, { recursive: true });
  const repo = yield* makeRepo(root);

  const plan = yield* makePlan(repo, files, undefined, {
    force: input.force ? ['**'] : [],
    apps: appKinds(shoemakerConfig),
  });

  yield* applyPlan(root, plan);
  yield* writeFile(root, CONFIG_PATH, renderConfigFile(shoemakerConfig));
  const lock = yield* nextLock(undefined, plan, cliVersion);
  yield* writeLock(root, lock);
  yield* Console.log(renderSummary(plan, s));
  yield* Console.log(s.green(`Created ${shoemakerConfig.name} in ${root}`));

  if (input.git && !(yield* fs.exists(path.join(root, '.git')))) {
    const code = yield* runInherit('git', ['init', '-q'], root);

    if (code !== 0) yield* Console.error(s.yellow('git init failed; skipped'));
    else {
      // One commit of exactly what shoemaker generated, so later diffs show
      // what changed since. Nix flakes also only see git-tracked files.
      yield* runInherit('git', ['add', '-A'], root);

      const committed = yield* runInherit(
        'git',
        ['commit', '-q', '-m', 'init via shoemaker'],
        root,
      );

      if (committed !== 0) {
        yield* Console.error(
          s.yellow(
            'git commit failed (are user.name and user.email set?); the files are staged',
          ),
        );
      }
    }
  }

  const relative = path.relative(path.resolve(), root);
  const cd = String.startsWith('..')(relative) ? root : relative;
  yield* Console.log(
    Array.join(
      [
        '',
        s.bold('Next steps'),
        ...(cd === '' ? [] : [`  cd ${cd}`]),
        // Installing is left to the user: it touches the network and caches.
        '  bun install',
        // Rulesync writes each harness's MCP and skill files; commit them.
        ...(hasAgentToolingSync(shoemakerConfig)
          ? ['  bun run agents:sync']
          : []),
        // lint:check is a task-runner aggregate, not a package script.
        shoemakerConfig.taskRunner === 'nx'
          ? `  bunx nx run-many -t lint:check && bunx nx run ${shoemakerConfig.name}:lint:check:root`
          : "  bunx turbo run lint:check '//#lint:check:root'",
        '  bunx shoemaker doctor',
      ],
      '\n',
    ),
  );
});

export const initCommand = Command.make('init', config, runInit).pipe(
  Command.withDescription(
    'Scaffold a new repo. Prompts for anything not passed as a flag; --yes takes defaults.',
  ),
);
