import { Array, String } from 'effect';

import {
  type AlchemyProvider,
  type App,
  hasInfraScripts,
  renderingOf,
  type ShoemakerConfig,
  type StateStore,
} from '../../config/schema.ts';
import type { Contribution, GenContext } from '../../engine/types.ts';
import { pascalCase } from '../apps/common.ts';
import { apiRuntimes, contractName } from '../apps/mount.ts';
import { catalogDeps, jsonMerge, seed, shellRunner } from '../shared.ts';
import type { TaskDef } from '../task-runner/model.ts';
import { readsInfisical } from './infisical.ts';
import { PROFILE_MODULE } from './profile.ts';
import {
  alchemyProviders,
  ciDeploy,
  DEV_STAGE,
  deployTarget,
  PROD_STAGE,
  PROVIDERS,
  previewsOn,
} from './target.ts';

// One Stack at the workspace root deploys every app (alchemy's single-stack
// monorepo layout): alchemy.run.ts names the Stack, picks providers and the
// state store, and yields each app's resource.
// https://alchemy.run/project-structure/monorepo-single-stack/
// https://alchemy.run/infrastructure-as-code/stack/

// GitHub manages repos and Actions secrets and variables; it hosts no apps.
// https://alchemy.run/github/setup/
const providerModules = {
  aws: { name: 'AWS', pkg: '@alchemy.run/aws' },
  cloudflare: { name: 'Cloudflare', pkg: '@alchemy.run/cloudflare' },
  github: { name: 'GitHub', pkg: '@alchemy.run/github' },
} as const;

type Cloud = 'cloudflare' | 'aws';

// Every registered provider plus the state store's cloud, in package order
// (oxfmt sorts imports).
const providerImports = (config: ShoemakerConfig, state: StateStore) => {
  const providers = alchemyProviders(config);

  return Array.filter(
    PROVIDERS,
    (provider) => providers.includes(provider) || provider === state,
  );
};

const providerCall = (provider: AlchemyProvider) =>
  `${providerModules[provider].name}.providers()`;

// The Stack's `providers` value. Layer.mergeAll builds its layers in
// parallel, and AWS's provides the ProfileStore the others need, so AWS goes
// underneath them with provideMerge.
// \`extra\` holds provider calls beyond the three clouds (\`Infisical.providers()\`).
export const providersExpression = (
  providers: ReadonlyArray<AlchemyProvider>,
  extra: ReadonlyArray<string> = [],
) => {
  const rest = [
    ...Array.map(
      Array.filter(providers, (provider) => provider !== 'aws'),
      providerCall,
    ),
    ...extra,
  ];

  const [only] = rest;

  const merged =
    rest.length > 1 ? `Layer.mergeAll(${Array.join(rest, ', ')})` : only;

  if (!providers.includes('aws')) {
    // No provider yet: add one here with the first resource that needs it.
    return merged ?? 'Layer.empty';
  }

  return merged === undefined
    ? providerCall('aws')
    : `${merged}.pipe(Layer.provideMerge(${providerCall('aws')}))`;
};

// A Vite site declared in the Stack itself, its rootDir anchored to
// alchemy.run.ts so it resolves the same wherever alchemy runs.
// https://alchemy.run/cloudflare/frontend/vite/
// https://alchemy.run/aws/frontend/tanstack-start/
// `host` writes the hostname a stage binds for a domain.
type Website = (
  id: string,
  dir: string,
  app: App,
  host: (domain: string) => string,
) => string;

const anchored = (file: string) =>
  `path.resolve(import.meta.dirname, '${file}')`;

// One prop per line; a `//` entry is a comment above the next prop.
const declaration = (
  constructor: string,
  id: string,
  props: ReadonlyArray<string>,
) =>
  `${constructor}('${id}', {\n${Array.join(
    Array.map(props, (prop) =>
      String.startsWith('//')(prop) ? `      ${prop}\n` : `      ${prop},\n`,
    ),
    '',
  )}    })`;

const website =
  (constructor: string): Website =>
  (id, dir) =>
    declaration(constructor, id, [`rootDir: ${anchored(dir)}`]);

const domainProp = (app: App, host: (domain: string) => string) =>
  app.domain === undefined ? [] : [`domain: ${host(app.domain)}`];

// An Effect UI app builds itself (`bun run build`); alchemy has no Effect UI
// constructor, so the generic static site deploys the build. On Cloudflare
// an ssr app's Worker (src/worker.ts) hands every request no built file
// answers to the build's web handler, and a SPA's misses get the app shell.
// https://alchemy.run/cloudflare/frontend/static-site/
const effectUiCloudflare: Website = (id, dir, app, host) =>
  declaration(
    'Cloudflare.Website.StaticSite',
    id,
    renderingOf(app) === 'ssr'
      ? [
          `cwd: ${anchored(dir)}`,
          "command: 'bun run build'",
          "outdir: 'dist/client'",
          `main: ${anchored(`${dir}/src/worker.ts`)}`,
          ...domainProp(app, host),
        ]
      : [
          `cwd: ${anchored(dir)}`,
          "command: 'bun run build'",
          "outdir: 'dist'",
          "assets: { notFoundHandling: 'single-page-application' }",
          ...domainProp(app, host),
        ],
  );

// https://alchemy.run/aws/frontend/static-site/
const effectUiAws: Website = (id, dir, app) =>
  declaration(
    'AWS.Website.StaticSite',
    id,
    renderingOf(app) === 'ssr'
      ? [
          `path: ${anchored(dir)}`,
          "build: { command: 'bun run build', output: 'dist/client' }",
          '// The prerendered pages only: on-demand rendering (dist/server) is',
          '// not wired on AWS, so a path the build did not list is a 404.',
          "errorPage: '404.html'",
        ]
      : [
          `path: ${anchored(dir)}`,
          "build: { command: 'bun run build', output: 'dist' }",
          'spa: true',
        ],
  );

// A domain string binds the custom domain (alchemy owns its DNS record and
// certificate), through `hostname` so only prod holds the domain itself; AWS
// takes a router instead, so its domain stays hand-written.
const websites: Readonly<Record<Cloud, Partial<Record<App['kind'], Website>>>> =
  {
    cloudflare: {
      'tanstack-start': website('Cloudflare.Website.Vite'),
      'effect-ui': effectUiCloudflare,
    },
    aws: {
      'tanstack-start': website('AWS.Website.TanStackStart'),
      'effect-ui': effectUiAws,
    },
  };

// The Effect API declares its own Worker (apps/<name>/src/worker.ts), which
// the Stack imports by path: a root dependency on a workspace package would be
// a cycle, as every package already depends on the root.
// https://alchemy.run/cloudflare/compute/workers/
const workerApps = (config: ShoemakerConfig) =>
  Array.filter(
    config.apps,
    (app) => app.kind === 'effect-api' && apiRuntimes(config, app).worker,
  );

type Deployed =
  | { readonly app: App; readonly kind: 'website'; readonly statement: string }
  | { readonly app: App; readonly kind: 'worker' };

// Cloudflare binds a hostname to one Worker, so a preview with production's
// domain would fail or take it over: prod binds the domain, every other stage
// a subdomain of it (a hostname can't hold the `_` of dev_$USER).
const hostname = (domain: string, subdomain: string) =>
  `stage === '${PROD_STAGE}' ? ${domain} : \`\${String.replaceAll('_', '-')(stage)}.${subdomain}\``;

// The Stack names it only when several apps bind a domain.
const HOST = `    const host = (domain: string) =>
      ${hostname('domain', `\${domain}`)};`;

// The apps that bind a custom domain: Effect UI ones with `domain`, on
// Cloudflare.
const domainApps = (config: ShoemakerConfig) =>
  deployTarget(config) === 'cloudflare'
    ? Array.filter(
        config.apps,
        (app) => app.kind === 'effect-ui' && app.domain !== undefined,
      )
    : [];

const deployed = (config: ShoemakerConfig): ReadonlyArray<Deployed> => {
  const target = deployTarget(config);

  if (target === 'none') return [];
  const workers = new Set(workerApps(config));
  const isShared = domainApps(config).length > 1;

  return Array.flatMap(config.apps, (app): ReadonlyArray<Deployed> => {
    if (workers.has(app)) return [{ app, kind: 'worker' }];
    const declare = websites[target][app.kind];

    return declare === undefined
      ? []
      : [
          {
            app,
            kind: 'website',
            statement: declare(
              pascalCase(app.name),
              `apps/${app.name}`,
              app,
              (domain) =>
                isShared
                  ? `host('${domain}')`
                  : hostname(`'${domain}'`, domain),
            ),
          },
        ];
  });
};

const camelCase = (name: string) => String.uncapitalize(pascalCase(name));

// Remote stores are created on first use, even by a plan.
// https://alchemy.run/state-store/
// \`definedUrl\`: the Stack reads Postgres state's URL through the
// \`StateDatabaseUrl\` definition infra/infisical.ts exports.
export const stateExpression = (state: StateStore, definedUrl = false) => {
  switch (state) {
    case 'local': {
      return 'Alchemy.localState()';
    }

    case 'postgres': {
      return definedUrl
        ? 'postgresState({ url: StateDatabaseUrl })'
        : "postgresState({ url: Config.Redacted('STATE_DATABASE_URL') })";
    }

    case 'cloudflare':
    case 'aws': {
      return `${providerModules[state].name}.state()`;
    }
  }
};

// Alchemy's own Postgres store, its URL read through the Stack's secrets. It
// keeps what Infisical.Secret writes unencrypted unless the Stack adds a
// state-encryption layer, so the comment says so where the store is chosen.
export const POSTGRES_STATE_IMPORT =
  "import { postgresState } from '@alchemy.run/sql/PostgresState';";

export const POSTGRES_STATE_PACKAGES = ['@alchemy.run/sql', '@effect/sql-pg'];

export const postgresStateComment = (infisical: boolean) =>
  infisical
    ? `    // State lives in Postgres at STATE_DATABASE_URL. It holds the values stacks
    // write with Infisical.Secret unencrypted unless the Stack adds Alchemy's
    // state encryption. https://alchemy.run/state-store/
`
    : `    // State lives in Postgres at STATE_DATABASE_URL, read from your shell's
    // environment. It holds the secret values resources keep in state
    // unencrypted unless the Stack adds Alchemy's state encryption.
    // https://alchemy.run/state-store/
`;

// Local state is enough while the Stack only loads secrets.
const LOCAL_STATE_COMMENT = `    // Local state (.alchemy/, gitignored) holds nothing while this Stack makes
    // no resources, so every machine loads the same secrets without sharing
    // it. Before adding a resource, move to a remote state store
    // (infra.state in shoemaker.config.ts).
`;

const stateComment = (state: StateStore, infisical: boolean) => {
  if (state === 'postgres') return postgresStateComment(infisical);

  return state === 'local' && infisical ? LOCAL_STATE_COMMENT : '';
};

// Whether the Stack binds a custom domain.
export const bindsDomain = (config: ShoemakerConfig) =>
  domainApps(config).length > 0;

// A preview deploy keeps one comment on its pull request listing the stage's
// URLs; the stable logical ID makes each deploy edit it in place. GitHubEnv is
// undefined outside Actions, and `pr` unset on a push.
// https://alchemy.run/environments/ci/
const commentStatements = (list: ReadonlyArray<Deployed>) => [
  '    const github = yield* GitHub.GitHubEnv;',
  Array.join(
    [
      '    if (github?.pr !== undefined) {',
      "      yield* GitHub.Comment('PreviewComment', {",
      '        owner: github.owner,',
      '        repository: github.repository,',
      '        issueNumber: github.pr,',
      `        body: Output.interpolate\`Preview stage \\\`\${stage}\\\`:\\n${Array.join(
        Array.map(
          list,
          ({ app }) => `- ${app.name}: \${${camelCase(app.name)}.url}`,
        ),
        '\\n',
      )}\`,`,
      '      });',
      '    }',
    ],
    '\n',
  ),
];

const spansLines = String.includes('\n');

// One statement per entry, with a blank line where anti-slop's
// require-readable-spacing wants one: around a statement that spans lines,
// and before control flow.
const spaced = (statements: ReadonlyArray<string>) =>
  Array.join(
    Array.map(statements, (statement, index) =>
      index > 0 &&
      (spansLines(statement) ||
        spansLines(statements[index - 1] ?? '') ||
        String.startsWith('    if ')(statement))
        ? `\n${statement}`
        : statement,
    ),
    '\n',
  );

// A hosted wiki deploys with the Stack (shoemaker-wiki/alchemy). Beside a
// board the repo already depends on, its thread references link into the
// board's app.
interface WikiDeploy {
  readonly props: ReadonlyArray<string>;
  readonly isPrivate: boolean;
  readonly board: boolean;
}

const BOARD_PACKAGE = 'shoemaker-board';

const wikiDeploy = (ctx: GenContext): WikiDeploy | undefined => {
  const { wiki } = ctx.config;

  if (wiki?.hosting !== 'cloudflare') return undefined;
  const board = ctx.installed.includes(BOARD_PACKAGE);
  const isPrivate = wiki.visibility !== 'public';

  return {
    props: [
      'root: import.meta.dirname',
      ...(isPrivate
        ? []
        : [
            '// Anyone may read it; private wikis sit behind Access.',
            "visibility: 'public'",
          ]),
      ...(wiki.domain === undefined
        ? []
        : [
            `// Prod serves ${wiki.domain}, every other stage <stage>.${wiki.domain}.`,
            `domain: '${wiki.domain}'`,
          ]),
      ...(board ? ['boardAppUrl: board.appUrl'] : []),
    ],
    isPrivate,
    board,
  };
};

const wikiStatements = (wiki: WikiDeploy | undefined) =>
  wiki === undefined
    ? []
    : [
        ...(wiki.board ? ['    const board = yield* Board();'] : []),
        `    const wiki = yield* Wiki({\n${Array.join(
          Array.map(wiki.props, (prop) =>
            String.startsWith('//')(prop)
              ? `      ${prop}\n`
              : `      ${prop},\n`,
          ),
          '',
        )}    });`,
      ];

const runSource = (
  config: ShoemakerConfig,
  state: StateStore,
  wiki: WikiDeploy | undefined,
) => {
  const list = deployed(config);
  const board = wiki?.board === true;
  const hasWebsite = Array.some(list, (entry) => entry.kind === 'website');
  const providers = alchemyProviders(config);
  const deployment = ciDeploy(config);

  const comment =
    deployment !== undefined && previewsOn(deployment.ci) && list.length > 0;

  const domain = bindsDomain(config);
  const needsStage = comment || domain;
  const infisical = readsInfisical(config);

  const effectImports = [
    ...(state === 'postgres' && !infisical ? ['Config'] : []),
    'Effect',
    ...(providers.length === 1 && !board ? [] : ['Layer']),
    ...(hasWebsite ? ['Path'] : []),
    ...(domain ? ['String'] : []),
  ];

  const imports = [
    ...Array.map(
      providerImports(config, state),
      (provider) =>
        `import * as ${providerModules[provider].name} from '${providerModules[provider].pkg}';`,
    ),
    ...(state === 'postgres' ? [POSTGRES_STATE_IMPORT] : []),
    ...(board
      ? ["import * as DomainCloudflare from '@alchemy.run/domain/Cloudflare';"]
      : []),
    "import * as Alchemy from 'alchemy';",
    ...(comment ? ["import * as Output from 'alchemy/Output';"] : []),
    `import { ${Array.join(effectImports, ', ')} } from 'effect';`,
    ...Array.map(
      Array.filter(list, (entry) => entry.kind === 'worker'),
      ({ app }) =>
        `import ${pascalCase(app.name)} from './apps/${app.name}/src/worker.ts';`,
    ),
    ...(infisical
      ? [
          "import { Secret } from 'shoemaker-alchemy/secrets';",
          `import {\n  infisicalStore,\n  ownedSecrets,${state === 'postgres' ? '\n  StateDatabaseUrl,' : ''}\n  stageSecrets,\n} from './infra/infisical.ts';`,
          "import * as RootSecrets from './secrets.ts';",
        ]
      : []),
    ...(board ? ["import { Board } from 'shoemaker-board/alchemy';"] : []),
    ...(wiki === undefined
      ? []
      : [
          infisical && wiki.isPrivate
            ? "import { Wiki, WikiAllowedEmails } from 'shoemaker-wiki/alchemy';"
            : "import { Wiki } from 'shoemaker-wiki/alchemy';",
        ]),
    `import { refuseOtherProfiles } from './${PROFILE_MODULE}';`,
  ];

  const statements = [
    ...(hasWebsite ? ['    const path = yield* Path.Path;'] : []),
    ...(needsStage ? ['    const stage = yield* Alchemy.Stage;'] : []),
    ...(domainApps(config).length > 1 ? [HOST] : []),
    ...Array.map(list, (entry) =>
      entry.kind === 'worker'
        ? `    const ${camelCase(entry.app.name)} = yield* ${pascalCase(entry.app.name)};`
        : `    const ${camelCase(entry.app.name)} = yield* ${entry.statement};`,
    ),
    ...wikiStatements(wiki),
    ...(comment ? commentStatements(list) : []),
  ];

  const outputs = [
    ...Array.map(
      list,
      ({ app }) => `      ${camelCase(app.name)}: ${camelCase(app.name)}.url,`,
    ),
    ...(board ? ['      boardApp: board.appUrl,'] : []),
    ...(wiki === undefined ? [] : ['      wiki: wiki.url,']),
  ];

  const program =
    outputs.length === 0
      ? 'Effect.succeed({})'
      : `Effect.gen(function* () {\n${spaced(statements)}\n\n    return {\n${Array.join(outputs, '\n')}\n    };\n  })`;

  return `${Array.join(imports, '\n')}

Effect.runSync(refuseOtherProfiles);

// The repo's app Stack. \`infra:dev\` runs it locally as stage dev,
// \`infra:deploy\` deploys stage prod. Paths are anchored to this file because
// alchemy resolves relative paths from where it runs.${
    infisical
      ? `
// Its \`Config\` values come from Infisical (infra/infisical.ts, which also
// says how to log in once).`
      : ''
  }
export default Alchemy.Stack(
  '${config.name}',
  {
    providers: ${providersExpression(providers, board ? ['DomainCloudflare.providers()'] : [])},
${stateComment(state, infisical)}    state: ${stateExpression(state, infisical)},${infisical ? '\n    secrets: stageSecrets,' : ''}
  },
  ${program},
);
${infisical ? definitionsExport(wiki?.isPrivate === true) : ''}`;
};

// What \`alchemy-shell check\` proves and \`set\` writes. A private wiki
// reads its allow list (WIKI_ALLOWED_EMAILS) from the stage's secrets.
const definitionsExport = (wikiAllowList: boolean) => `
// Every secret the repo defines, for \`bun run secrets:check\` and
// \`bun run secrets:set\`. Add the module of each package that defines one.
${
  wikiAllowList
    ? `export const secretDefinitions = Secret.all(
  [RootSecrets, ownedSecrets, { WikiAllowedEmails }],
  { store: infisicalStore },
);`
    : `export const secretDefinitions = Secret.all([RootSecrets, ownedSecrets], {
  store: infisicalStore,
});`
}

// The profile shoemaker-alchemy/stack-secrets logs in with when a script
// reads a stage itself.
export { alchemyProfile } from './infra/profile.ts';
`;

// The root \`secrets.ts\` seed: values a person holds that no package reads.
export const ROOT_SECRETS_SOURCE = `// Values a person holds that scripts, builds, tools and CI read, each defined
// once. A value a package reads is defined in that package instead, with its
// module added to \`Secret.all\` in alchemy.run.ts. Effect code reads one with
// \`yield* SentryToken\`.
//
//   bun run secrets:check --stage prod     proves every definition has a value
//   bun run secrets:set NAME --stage prod < file
//
// import { Secret } from 'shoemaker-alchemy/secrets';
//
// export const SentryToken = Secret.redacted('SENTRY_AUTH_TOKEN', {
//   description: 'Sentry symbol upload',
// });
// export const MacSigningP12 = Secret.redacted('MAC_SIGNING_P12_BASE64', {
//   description: 'Developer ID certificate, base64 .p12',
//   stages: ['prod'],
// });

// oxlint-disable-next-line unicorn/require-module-specifiers -- keeps this a module alchemy.run.ts can import until it defines something
export {};
`;

// The scripts call alchemy directly: the Stack loads its own secrets
// (infra/infisical.ts), so no secrets manager wraps it.
// \`infra:dev\` runs the Stack locally (AWS needs Docker):
// https://alchemy.run/cli/dev/
// https://alchemy.run/cloudflare/local-development/
// https://alchemy.run/aws/local-development/
// Stages are fixed rather than alchemy's per-user live_$USER / dev_$USER:
// \`prod\` is the stage CI deploys too, so there is one production whichever
// machine deployed last. A deploy you ran is one you meant (\`--yes\`); a
// destroy still asks.
// https://alchemy.run/environments/stages/
export const alchemyCommand = (args: string, stage: string) =>
  `alchemy ${args} --stage ${stage}`;

// What a workstation runs: with `infra.profile`, under that alchemy profile.
// CI logs in from the environment and has no profiles, so its commands
// (alchemyCommand) never name one.
export const workstationCommand = (
  config: ShoemakerConfig,
  args: string,
  stage: string,
) =>
  config.infra.kind === 'alchemy' && config.infra.profile !== undefined
    ? `${alchemyCommand(args, stage)} --profile ${config.infra.profile}`
    : alchemyCommand(args, stage);

const infraScripts = (config: ShoemakerConfig) => {
  const scripts: Record<string, string> = {};

  if (hasInfraScripts(config)) {
    scripts['infra:dev'] = workstationCommand(config, 'dev', DEV_STAGE);
    scripts['infra:plan'] = workstationCommand(config, 'plan', PROD_STAGE);
    scripts['infra:deploy'] = workstationCommand(
      config,
      'deploy --yes',
      PROD_STAGE,
    );
    scripts['infra:destroy'] = workstationCommand(
      config,
      'destroy',
      PROD_STAGE,
    );
  }

  if (readsInfisical(config)) {
    scripts.shell = shellRunner(config);
    scripts['secrets:login'] = `${shellRunner(config)} login`;
    scripts['secrets:check'] = `${shellRunner(config)} check`;
    scripts['secrets:set'] = `${shellRunner(config)} set`;
  }

  return scripts;
};

const rootTasks = (config: ShoemakerConfig): ReadonlyArray<TaskDef> => {
  // The root typecheck and lint read alchemy.run.ts, which imports each
  // Worker's source and, through it, the API's contract, so those sources are
  // part of their cache key.
  const inputs = Array.flatMap(workerApps(config), (app) => [
    `apps/${app.name}/package.json`,
    `apps/${app.name}/src/**`,
    `packages/${contractName(app)}/package.json`,
    `packages/${contractName(app)}/src/**`,
  ]);

  return inputs.length === 0
    ? []
    : Array.map(['typecheck', 'oxlint:check', 'oxlint:fix'], (name) => ({
        name,
        root: true,
        inputs,
      }));
};

export const alchemyInfra = (ctx: GenContext): Contribution => {
  const { config } = ctx;

  if (config.infra.kind !== 'alchemy') return {};
  const { state } = config.infra;
  const wiki = wikiDeploy(ctx);

  // A static site deploys its own build; every other website needs the
  // framework builders.
  const buildsFramework = Array.some(
    deployed(config),
    (entry) => entry.kind === 'website' && entry.app.kind !== 'effect-ui',
  );

  // The CLI runs from the root, so alchemy.run.ts's imports (and alchemy's
  // Bun runtime peer) are root dependencies.
  const devDependencies = [
    '@effect/platform-bun',
    'alchemy',
    'effect',
    ...Array.map(
      providerImports(config, state),
      (provider) => providerModules[provider].pkg,
    ),
    // Optional alchemy peer that builds framework sites (Vite, TanStack Start)
    // for deployment.
    ...(buildsFramework ? ['@alchemy.run/frontend-frameworks'] : []),
    ...(state === 'postgres' ? POSTGRES_STATE_PACKAGES : []),
    ...(readsInfisical(config)
      ? ['@alchemy.run/infisical', 'shoemaker-alchemy']
      : []),
    // shoemaker-wiki/alchemy defines its allow list with shoemaker-alchemy's
    // secrets, an optional peer.
    ...(wiki === undefined || readsInfisical(config)
      ? []
      : ['shoemaker-alchemy']),
    ...(wiki?.board === true ? ['@alchemy.run/domain'] : []),
  ];

  return {
    files: [
      seed('alchemy.run.ts', runSource(config, state, wiki)),
      ...(readsInfisical(config)
        ? [seed('secrets.ts', ROOT_SECRETS_SOURCE)]
        : []),
      jsonMerge('package.json', {
        scripts: infraScripts(config),
        devDependencies: catalogDeps(devDependencies),
      }),
    ],
    tasks: rootTasks(config),
    // Credentials come from alchemy profiles, so no provider credential vars.
    // The profile itself is no env var here: alchemy reads ALCHEMY_PROFILE only
    // from the shell, never a .env file, while the stack declares `secrets`, so
    // `infra.profile` puts it on the scripts and in .envrc instead.
    // https://alchemy.run/environments/stages/
    // https://alchemy.run/environments/profiles/
    env: [
      {
        key: 'ALCHEMY_STAGE',
        description: hasInfraScripts(config)
          ? 'Alchemy stage for the plain `alchemy` CLI (the infra:* scripts pass --stage)'
          : 'Alchemy stage for the plain `alchemy` CLI',
      },
    ],
    catalog: devDependencies,
    gitignore: ['.alchemy/'],
  };
};
