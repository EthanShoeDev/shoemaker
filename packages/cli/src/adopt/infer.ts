import {
  Array,
  Effect,
  Option,
  type PlatformError,
  Record,
  String,
  Struct,
  pipe,
} from 'effect';

import {
  allDeps,
  hasDep,
  kebab,
  readWorkspace,
  scopeFor,
  type Manifest,
} from '../checks/workspace.ts';
import {
  defaultConfig,
  stateAllowsInfisical,
  type App,
  type DeployTarget,
  type Infra,
  type StateStore,
  type Package,
  type ShoemakerConfig,
} from '../config/schema.ts';
import { globAll } from '../doctor/shared.ts';
import type { Repo } from '../engine/repo.ts';
import { contractName } from '../generators/apps/mount.ts';

// Reads an existing repo and guesses the shoemaker.config.ts that describes it,
// so `shoemaker adopt` can start from the repo's real shape.

const MAX_SOURCE_FILES = 200;

// Server-side markers only: HttpApi/HttpApiClient also appear in clients.
const HTTP_SERVER =
  /\bHttpApiBuilder\b|\b(?:Bun|Node)HttpServer\b|\bHttp(?:Layer)?Router\.serve\b|\bHttpServer\.serve\b/u;

const EFFECT_CLI = /from ['"](?:effect\/cli|@effect\/cli)(?:\/[\w]+)?['"]/u;

export const appKindOf = Effect.fnUntraced(function* (
  repo: Repo,
  manifest: Manifest,
) {
  const { pkg } = manifest;

  if (hasDep(pkg, '@tanstack/react-start')) return 'tanstack-start' as const;

  // An Effect UI native app is an Expo project too.
  if (hasDep(pkg, '@effect/ui-native')) return 'effect-ui-native' as const;

  if (hasDep(pkg, 'expo')) return 'expo' as const;

  // Effect UI ships in `effect` since 4.2; earlier apps depend on the
  // `@effect/ui` snapshot. Every web app has the devtools.
  if (hasDep(pkg, '@effect/ui') || hasDep(pkg, '@effect/ui-devtools'))
    return 'effect-ui' as const;

  if (!hasDep(pkg, 'effect')) return undefined;

  const platform =
    hasDep(pkg, '@effect/platform-bun') || hasDep(pkg, '@effect/platform-node');

  const files = yield* repo.glob(`${manifest.dir}/src/**/*.{ts,tsx}`);

  const sources = yield* Effect.forEach(
    files.slice(0, MAX_SOURCE_FILES),
    (file) => Effect.map(repo.read(file), (source) => source ?? ''),
    { concurrency: 1 },
  );

  if (platform && Array.some(sources, (source) => HTTP_SERVER.test(source)))
    return 'effect-api' as const;

  if (
    pkg.bin !== undefined &&
    (hasDep(pkg, '@effect/cli') ||
      Array.some(sources, (source) => EFFECT_CLI.test(source)))
  ) {
    return 'effect-cli' as const;
  }

  return undefined;
});

// A site serves an effect-api app when it depends on the API's package and
// has an /api splat route.
const servedApiOf = Effect.fnUntraced(function* (
  repo: Repo,
  site: Manifest,
  found: ReadonlyArray<{ readonly app: App; readonly manifest: Manifest }>,
) {
  if (!(yield* repo.exists(`${site.dir}/src/routes/api.$.ts`)))
    return undefined;

  return Option.getOrUndefined(
    Array.findFirst(
      found,
      ({ app, manifest }) =>
        app.kind === 'effect-api' &&
        manifest.pkg.name !== undefined &&
        hasDep(site.pkg, manifest.pkg.name),
    ).pipe(Option.map(({ app }) => app.name)),
  );
});

// Config and tooling packages are rendered by shoemaker itself (or replaced by
// shoemaker-*), and env/infra come from the secrets/infra generators.
const NOT_LIBRARY =
  /^(?:env|infra|assets|scripts|tooling|.*-config|.*-plugins?|config|tsconfig|eslint-.*)$/u;

const looksLikeLibrary = Effect.fnUntraced(function* (
  repo: Repo,
  manifest: Manifest,
) {
  const base = Array.lastNonEmpty(String.split(manifest.dir, '/'));

  if (
    String.startsWith('packages/config/')(manifest.dir) ||
    String.startsWith('packages/vendor/')(manifest.dir)
  )
    return false;

  if (NOT_LIBRARY.test(base)) return false;

  if (manifest.pkg.exports === undefined && manifest.pkg.main === undefined)
    return false;

  return (yield* repo.glob(`${manifest.dir}/src/**/*.{ts,tsx}`)).length > 0;
});

const uniqueBy = <A extends { readonly name: string }>(
  items: ReadonlyArray<A>,
) => [
  ...new Map(Array.map(items, (item) => [item.name, item] as const)).values(),
];

const PROVIDERS: ReadonlyArray<readonly ['cloudflare' | 'aws', RegExp]> = [
  [
    'cloudflare',
    /from ['"](?:alchemy(?:-effect)?\/[Cc]loudflare|@alchemy\.run\/cloudflare)[\w/'"-]*/u,
  ],
  [
    'aws',
    /from ['"](?:alchemy(?:-effect)?\/(?:AWS|aws)|@alchemy\.run\/aws)[\w/'"-]*/u,
  ],
];

const GITHUB_PROVIDER =
  /from ['"](?:alchemy(?:-effect)?\/(?:GitHub|github)|@alchemy\.run\/github)[\w/'"-]*/u;

const STATE_STORES: ReadonlyArray<readonly [StateStore, RegExp]> = [
  ['cloudflare', /\bCloudflare\.state\(/u],
  ['aws', /\bAWS\.state\(/u],
  ['postgres', /\bpostgresState\(/u],
];

// The credentials stack names the repository it writes to, as `owner` and
// `repository` strings (a const or a prop).
const STACK_OWNER = /\bowner\s*[:=]\s*['"]([^'"]+)['"]/u;
const STACK_REPOSITORY = /\brepository\s*[:=]\s*['"]([^'"]+)['"]/u;

// A CI deploy needs a cloud to deploy to and remote state; previews are on
// unless the deploy workflow has no pull_request trigger.
const inferCi = Effect.fnUntraced(function* (
  repo: Repo,
  deploy: DeployTarget,
  state: StateStore,
) {
  // The second name is the one older versions of shoemaker wrote.
  const github =
    (yield* repo.read('infra/github.run.ts')) ??
    (yield* repo.read('infra/github.ts'));

  const stack = github ?? (yield* repo.read('infra/gitea.run.ts'));

  if (stack === undefined || deploy === 'none' || state === 'local')
    return undefined;
  const owner = STACK_OWNER.exec(stack)?.[1];
  const name = STACK_REPOSITORY.exec(stack)?.[1];

  if (owner === undefined || name === undefined) return undefined;

  if (github === undefined)
    return { forge: 'gitea' as const, repository: `${owner}/${name}` };
  const workflow = yield* repo.read('.github/workflows/deploy.yml');

  const previews =
    workflow === undefined || String.includes('pull_request')(workflow);

  const repository = `${owner}/${name}`;

  return previews ? { repository } : { repository, previews: false };
});

type AlchemyInfra = Extract<Infra, { readonly kind: 'alchemy' }>;

const inferInfra = Effect.fnUntraced(function* (repo: Repo) {
  const entrypoints = yield* globAll(repo, [
    'alchemy.run.ts',
    'apps/*/alchemy.run.ts',
    'packages/*/alchemy.run.ts',
  ]);

  if (entrypoints.length === 0) return { kind: 'none' as const };

  const files = [
    ...entrypoints,
    ...(yield* globAll(repo, [
      'infra/**/*.ts',
      'packages/infra/**/*.ts',
      'apps/*/infra/**/*.ts',
    ])),
  ].slice(0, MAX_SOURCE_FILES);

  const sources = yield* Effect.forEach(
    files,
    (file) => Effect.map(repo.read(file), (source) => source ?? ''),
    { concurrency: 1 },
  );

  const first = <A>(table: ReadonlyArray<readonly [A, RegExp]>) =>
    Array.findFirst(table, ([, pattern]) =>
      Array.some(sources, (source) => pattern.test(source)),
    ).pipe(Option.map(([value]) => value));

  // Cloudflare hosts every app kind shoemaker scaffolds, so it wins a tie.
  const deploy = Option.getOrElse(first(PROVIDERS), (): DeployTarget => 'none');
  const github = Array.some(sources, (source) => GITHUB_PROVIDER.test(source));

  const state = Option.getOrElse(
    first(STATE_STORES),
    (): StateStore => 'local',
  );

  const ci = yield* inferCi(repo, deploy, state);

  const infra: AlchemyInfra = { kind: 'alchemy', deploy, state };

  // The deploy target's provider is implied; only GitHub needs listing.
  const listed: AlchemyInfra = github
    ? { ...infra, providers: ['github'] }
    : infra;

  return ci === undefined ? listed : { ...listed, ci };
});

// What sync would otherwise get wrong about an app already on disk: an
// effect-ui app with no server entry is a SPA, and an effect-api app that lacks a Bun
// entry or a Worker on Cloudflare runs as the one it has.
const appOptionsOf = Effect.fnUntraced(function* (
  repo: Repo,
  app: App,
  deploy: { readonly cloudflare: boolean; readonly served: boolean },
) {
  const dir = `apps/${app.name}`;

  if (app.kind === 'effect-ui') {
    return (yield* repo.exists(`${dir}/src/entry.server.ts`))
      ? app
      : { ...app, rendering: 'spa' as const };
  }

  if (app.kind !== 'effect-api' || !deploy.cloudflare || deploy.served)
    return app;
  const bun = yield* repo.exists(`${dir}/src/bin.ts`);
  const worker = yield* repo.exists(`${dir}/src/worker.ts`);

  if (worker && !bun) return { ...app, runtime: 'worker' as const };

  if (bun && !worker) return { ...app, runtime: 'bun' as const };

  return app;
});

const repoName = (repo: Repo, manifest: Manifest | undefined) => {
  const raw = manifest?.pkg.name;

  if (raw === undefined) return kebab(repo.name);
  // `@wisely/monorepo` names the scope, not the project.
  const bare = String.replace(/^@[^/]+\//u, '')(raw);
  const scope = /^@([^/]+)\//u.exec(raw)?.[1];

  return kebab(
    scope !== undefined && /^(?:monorepo|root|workspace|repo)$/u.test(bare)
      ? scope
      : bare,
  );
};

export const inferConfig = (
  repo: Repo,
): Effect.Effect<ShoemakerConfig, PlatformError.PlatformError> =>
  Effect.gen(function* () {
    const workspace = yield* readWorkspace(repo);
    const name = repoName(repo, workspace?.root);
    const base = defaultConfig(name);

    if (workspace === undefined) return base;

    const found: Array<{ readonly app: App; readonly manifest: Manifest }> = [];
    const packages: Array<Package> = [];

    yield* Effect.forEach(
      workspace.packages,
      Effect.fnUntraced(function* (manifest) {
        const dirName = kebab(
          Array.lastNonEmpty(String.split(manifest.dir, '/')),
        );

        // A package under packages/ that ships a binary or a framework app is not
        // a library even if it exports code (HttpApi contracts are libraries).
        const looksLikeApp =
          manifest.pkg.bin !== undefined ||
          Array.some(
            [
              '@tanstack/react-start',
              'expo',
              '@effect/ui',
              '@effect/ui-devtools',
              '@effect/ui-native',
            ],
            (dep) => hasDep(manifest.pkg, dep),
          );

        if (String.startsWith('apps/')(manifest.dir)) {
          const kind = yield* appKindOf(repo, manifest);

          if (kind !== undefined)
            found.push({ app: { name: dirName, kind }, manifest });
        } else if (
          String.startsWith('packages/')(manifest.dir) &&
          !looksLikeApp &&
          (yield* looksLikeLibrary(repo, manifest))
        ) {
          packages.push({ name: dirName, kind: 'library' });
        }
      }),
      { concurrency: 1, discard: true },
    );

    // An effect-api app's contract package is generated with the app.
    const contracts = new Set(
      pipe(
        found,
        Array.filter(({ app }) => app.kind === 'effect-api'),
        Array.map(({ app }) => contractName(app)),
      ),
    );

    const infra = yield* inferInfra(repo);

    const served = yield* Effect.forEach(
      found,
      ({ app, manifest }) =>
        app.kind === 'tanstack-start'
          ? Effect.map(servedApiOf(repo, manifest, found), (api) =>
              api === undefined ? app : { ...app, api },
            )
          : Effect.succeed(app),
      { concurrency: 1 },
    );

    const apps = yield* Effect.forEach(
      served,
      (app) =>
        appOptionsOf(repo, app, {
          cloudflare: infra.kind === 'alchemy' && infra.deploy === 'cloudflare',
          served: Array.some(served, (site) => site.api === app.name),
        }),
      { concurrency: 1 },
    );

    const taskRunner =
      (yield* repo.exists('nx.json')) &&
      !(yield* repo.exists('turbo.jsonc')) &&
      !(yield* repo.exists('turbo.json'))
        ? ('nx' as const)
        : ('turbo' as const);

    const alchemySources = yield* Effect.forEach(
      ['alchemy.run.ts', 'infra/infisical.ts'],
      (file) => Effect.map(repo.read(file), (source) => source ?? ''),
      { concurrency: 1 },
    );

    const hasInfisicalSecrets = Array.some(alchemySources, (source) =>
      /\bInfisical\.Secrets\b/u.test(source),
    );

    const secrets =
      hasInfisicalSecrets && stateAllowsInfisical(infra)
        ? ('infisical' as const)
        : ('none' as const);

    const workflows = yield* repo.glob('.github/workflows/*.{yml,yaml}');

    const config: ShoemakerConfig = {
      ...base,
      scope: workspace.packages.length > 0 ? scopeFor(workspace) : name,
      description: workspace.root.pkg.description ?? '',
      apps: uniqueBy(apps),
      packages: uniqueBy(
        Array.filter(packages, (pkg) => !contracts.has(pkg.name)),
      ),
      taskRunner,
      secrets,
      // CI reads Postgres state's URL from Infisical, so without it the repo
      // can't have a CI deploy shoemaker generates.
      infra:
        infra.kind === 'alchemy' &&
        infra.state === 'postgres' &&
        secrets !== 'infisical'
          ? pipe(infra, Struct.omit(['ci']))
          : infra,
      ci: workflows.length > 0 ? 'github' : 'none',
      features: {
        changesets:
          (yield* repo.exists('.changeset')) ||
          Record.has(allDeps(workspace.root.pkg), '@changesets/cli'),
        agents: yield* repo.exists('AGENTS.md'),
        vscode: yield* repo.exists('.vscode'),
        openspec: yield* repo.exists('openspec/config.yaml'),
      },
      nixPackages: [],
      unmanaged: [],
    };

    return config;
  });
