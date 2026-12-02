import {
  Array as Arr,
  Option,
  pipe,
  Record as Rec,
  String as Str,
} from 'effect';

import {
  type DeployTarget,
  hasEffectUi,
  type ShoemakerConfig,
} from '../../config/schema.ts';
import type { GenContext, Generator, Renderer } from '../../engine/types.ts';
import { releasingApps } from '../apps/expo-release.ts';
import { ciDeploy, deployTarget } from '../infra/target.ts';
import {
  hasApp,
  hasExpoProject,
  managed,
  owned,
  ownedJson,
  region,
} from '../shared.ts';
import { WORKSPACE_ROOTS, type Workspace, workspaces } from './workspaces.ts';

const quote = (value: string) =>
  `'${pipe(value, Str.replaceAll('\\', '\\\\'), Str.replaceAll("'", "\\'"))}'`;

// Indents every line of a block (region markers included) by `spaces`.
const indent = (text: string, spaces: number) =>
  pipe(
    text,
    Str.split('\n'),
    Arr.map((line) =>
      line === '' ? line : `${Str.repeat(spaces)(' ')}${line}`,
    ),
    Arr.join('\n'),
  );

// `key: ['a', 'b'],` inline when it fits 80 columns, else one item per line,
// as oxfmt prints it.
const tsArray = (key: string, items: ReadonlyArray<string>, depth: number) => {
  const pad = Str.repeat(depth * 2)(' ');
  const flat = `${pad}${key}: [${Arr.join(Arr.map(items, quote), ', ')}],`;
  if (flat.length <= 80) return flat;
  const lines = Arr.map(items, (item) => `${pad}  ${quote(item)},`);
  return `${pad}${key}: [\n${Arr.join(lines, '\n')}\n${pad}],`;
};

export const lintFlags = (config: ShoemakerConfig) => {
  const start = hasApp(config, 'tanstack-start');
  return {
    react: start || hasApp(config, 'expo'),
    tanstackRouter: start,
    tanstackQuery: start,
    playwright: start,
    testingLibrary: start,
    web: start || hasApp(config, 'foldkit') || hasApp(config, 'effect-ui'),
    effectUi: hasEffectUi(config),
    varlock: config.secrets === 'varlock',
  };
};

const TAILWIND_WEB_APPS = new Set(['tanstack-start', 'effect-ui', 'foldkit']);

// Tailwind v4 entry of the first web app; oxfmt sorts classes against it. It
// matches plain calls only (`cn(…)`), so Effect UI's `h.div.class(…)` and
// Foldkit's `h.Class(…)` stay unsorted.
export const tailwindStylesheet = (config: ShoemakerConfig) =>
  pipe(
    Arr.findFirst(config.apps, (a) => TAILWIND_WEB_APPS.has(a.kind)),
    Option.map((app) => `./apps/${app.name}/src/styles.css`),
    Option.getOrUndefined,
  );

export const oxlintConfig: Renderer = (ctx, aggregate) => {
  const flags = pipe(
    Rec.toEntries(lintFlags(ctx.config)),
    Arr.filter(([, on]) => on),
    Arr.map(([flag]) => `${flag}: true,`),
  );
  const options = Arr.join(
    [
      `scope: ${quote(ctx.config.scope)},`,
      ...flags,
      ...(aggregate.ignore.length > 0
        ? [tsArray('ignorePatterns', aggregate.ignore, 0)]
        : []),
    ],
    '\n',
  );
  return [
    managed(
      'oxlint.config.ts',
      `import { defineShoemakerConfig } from 'shoemaker-oxlint-config';

export default defineShoemakerConfig({
${indent(region('options', options), 2)}
  // Project rules: every change carries a one-line reason above it.
  rules: {},
});
`,
    ),
  ];
};

export const oxfmtConfig: Renderer = (ctx, aggregate) => {
  const stylesheet = tailwindStylesheet(ctx.config);
  const options = [
    ...(stylesheet === undefined
      ? []
      : [`tailwindStylesheet: ${quote(stylesheet)},`]),
    ...(aggregate.ignore.length > 0
      ? [tsArray('ignorePatterns', aggregate.ignore, 0)]
      : []),
  ];
  return [
    managed(
      'oxfmt.config.ts',
      `import { defineShoemakerFormat } from 'shoemaker-oxfmt-config';

export default defineShoemakerFormat({
${indent(region('options', options.length > 0 ? Arr.join(options, '\n') : '// Shared defaults only.'), 2)}
});
`,
    ),
  ];
};

// knip finds most entries through its plugins (vite, vitest, expo, tanstack)
// and package.json exports/bin; these cover the app entrypoints it can't infer.
const knipEntries = (
  workspace: Workspace,
  target: DeployTarget,
): ReadonlyArray<string> => {
  switch (workspace.kind) {
    case 'tanstack-start': {
      return ['src/router.tsx', 'src/routes/**/*.{ts,tsx}', 'src/server.ts'];
    }
    case 'foldkit': {
      // With no index.html, knip sees neither entry @foldkit/vite-plugin
      // loads by its configured path.
      return workspace.rendering === 'ssr'
        ? ['src/entry.ts', 'src/entry.server.ts']
        : ['src/main.ts'];
    }
    case 'effect-ui': {
      // knip reads neither index.html nor HtmlServerVite's configured entry,
      // and alchemy.run.ts names the Cloudflare Worker by path.
      if (workspace.rendering === 'spa') return ['src/main.ts'];
      return [
        'src/entry.client.ts',
        'src/entry.server.ts',
        ...(target === 'cloudflare' ? ['src/worker.ts'] : []),
      ];
    }
    case 'expo': {
      return ['src/app/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'];
    }
    case 'effect-ui-native': {
      return ['src/main.ts'];
    }
    case 'effect-api': {
      return ['src/main.ts', 'src/server.ts'];
    }
    case 'effect-cli': {
      return ['src/bin.ts', 'src/main.ts'];
    }
    case 'library':
    case 'frontend':
    case 'theme': {
      return [];
    }
  }
};

interface Unseen {
  readonly why: string;
  readonly name: string;
}

const flowAndJsx =
  "NativeVitest strips React Native's Flow and JSX with these.";

// Dependencies a workspace uses only through a tool knip has no plugin for,
// each with the comment the generated knip.ts carries above it.
const KNIP_UNSEEN: Partial<Record<Workspace['kind'], ReadonlyArray<Unseen>>> = {
  foldkit: [
    {
      why: "Loaded by @foldkit/vite-plugin's devtools overlay; nothing imports it.",
      name: '@foldkit/devtools',
    },
  ],
  'effect-ui': [
    {
      why: '@effect/ui-devtools/node requires it; nothing here imports it.',
      name: '@effect/platform-node',
    },
  ],
  'effect-ui-native': [
    { why: "React Native's peer; the app never loads it.", name: 'react' },
    {
      why: 'The development client Expo builds the app into; nothing imports it.',
      name: 'expo-dev-client',
    },
    {
      why: "NativeMetro's release pre-bundle runs Vite; nothing imports it.",
      name: 'vite',
    },
    { why: flowAndJsx, name: 'flow-remove-types' },
    { why: flowAndJsx, name: 'sucrase' },
  ],
};

const knipUnseen = (workspace: Workspace) => KNIP_UNSEEN[workspace.kind] ?? [];

// The reason above the list when there is one, else above each group of
// dependencies it covers.
const unseenLines = (unseen: ReadonlyArray<Unseen>) => {
  const groups = Rec.toEntries(Arr.groupBy(unseen, (dep) => dep.why));
  const names = (deps: ReadonlyArray<Unseen>) =>
    Arr.map(deps, (dep) => dep.name);
  if (groups.length === 0) return [];
  if (groups.length === 1) {
    const [why, deps] = groups[0] ?? ['', []];
    return [`    // ${why}`, tsArray('ignoreDependencies', names(deps), 2)];
  }
  return [
    '    ignoreDependencies: [',
    ...Arr.flatMap(groups, ([why, deps]) => [
      `      // ${why}`,
      ...Arr.map(names(deps), (name) => `      ${quote(name)},`),
    ]),
    '    ],',
  ];
};

// `#server` resolves to the build (typecheck reads src/server.d.ts), so
// knip only finds it after `vite build`.
const knipUnresolved = (workspace: Workspace) =>
  workspace.kind === 'effect-ui' && workspace.rendering === 'ssr'
    ? [
        "    // The build's web handler (dist/server), absent until `vite build`.",
        tsArray('ignoreUnresolved', ['#server'], 2),
      ]
    : [];

const knipWorkspace = (workspace: Workspace, target: DeployTarget) => {
  const entry = knipEntries(workspace, target);
  const lines = [
    ...(entry.length > 0 ? [tsArray('entry', entry, 2)] : []),
    ...unseenLines(knipUnseen(workspace)),
    ...knipUnresolved(workspace),
  ];
  return lines.length === 0
    ? []
    : [`  ${quote(workspace.dir)}: {\n${Arr.join(lines, '\n')}\n  },`];
};

export const knipConfig: Renderer = (ctx, aggregate) => {
  const unseen = [
    'bun-types',
    ...(ctx.config.taskRunner === 'turbo' ? ['turbo'] : []),
  ];
  const body = Arr.join(
    [
      ...(aggregate.ignore.length > 0
        ? [tsArray('ignore', aggregate.ignore, 0)]
        : []),
      '// Used outside what knip can trace: bun-types only through the shared',
      "// tsconfig's `types`, the task runner only through `bunx`.",
      tsArray('ignoreDependencies', unseen, 0),
      'workspaces: {',
      // alchemy loads stacks/*.ts by path (`--config`), which knip can't see.
      `  '.': { entry: [${ciDeploy(ctx.config) === undefined ? "'*.ts'" : "'*.ts', 'stacks/*.ts'"}] },`,
      ...Arr.flatMap(workspaces(ctx), (workspace) =>
        knipWorkspace(workspace, deployTarget(ctx.config)),
      ),
      '},',
    ],
    '\n',
  );
  return [
    managed(
      'knip.ts',
      `import { defineKnipConfig } from 'shoemaker-knip-config';

export default defineKnipConfig({
${indent(region('workspaces', body), 2)}
});
`,
    ),
  ];
};

const jscpdIgnore = [
  '**/package.json',
  '**/bun.lock',
  '**/dist/**',
  '**/node_modules/**',
  '**/.turbo/**',
  '**/.nx/**',
  '**/.output/**',
  '**/.nitro/**',
  '**/.vite/**',
  '**/.tanstack/**',
  '**/.expo/**',
  '**/.alchemy/**',
  '**/.direnv/**',
  '**/coverage/**',
  '**/playwright-report/**',
  '**/test-results/**',
  '**/android/**',
  '**/ios/**',
  '**/*.svg',
  '**/*.gen.*',
  '**/generated/**',
  // drizzle-kit's migration snapshots: each repeats most of the one before.
  '**/migrations/*/snapshot.json',
  '**/vendor/**',
  '**/.agents/**',
  '**/.claude/**',
  '**/.github/**',
  '**/.changeset/**',
  '**/.external/**',
  '**/tmp/**',
  '**/README.md',
  '**/AGENTS.md',
  '**/CLAUDE.md',
  // changesets writes it; a fixed group's runs of "No changes" entries clone.
  '**/CHANGELOG.md',
];

// Shoemaker writes the same owned release helper into each app that ships
// Android releases, so two of them are a clone.
const releaseHelpers = (ctx: GenContext) => {
  const apps = releasingApps(ctx);
  return apps.length > 1
    ? Arr.map(apps, (app) => `**/apps/${app.name}/android-release.ts`)
    : [];
};

export const jscpdConfig: Renderer = (ctx, aggregate) => [
  ownedJson('.jscpd.json', {
    pattern: '**/*',
    ignore: Arr.dedupe([
      ...jscpdIgnore,
      ...releaseHelpers(ctx),
      ...Arr.map(aggregate.ignore, (glob) =>
        Str.startsWith('**/')(glob) ? glob : `**/${glob}`,
      ),
    ]),
    threshold: 0,
    minTokens: 50,
    minLines: 33,
    maxLines: 1000,
    maxSize: '100kb',
  }),
];

export const rootTsconfig: Generator = () => ({
  files: [
    owned(
      'tsconfig.json',
      `{
  "extends": "shoemaker-typescript-config/tsconfig.base.json",
  // Root config files default-export objects typed by tool packages, which
  // declaration emit cannot name; nothing here is published.
  "compilerOptions": {
    "declaration": false,
    "declarationMap": false
  },
  // Every TypeScript file outside the workspace packages, in any folder
  // (tool configs, alchemy stacks, scripts). Each package has its own
  // tsconfig; node_modules and dot-folders are skipped by the compiler.
  // tsc ignores .gitignore, so its other ignored folders are excluded here.
  "include": ["**/*"],
  "exclude": [${Arr.join(
    Arr.map(
      [...WORKSPACE_ROOTS, 'tmp', 'dist', 'coverage'],
      (root) => `"${root}"`,
    ),
    ', ',
  )}]
}
`,
    ),
  ],
});

// Every workspace shoemaker generates carries a test dir, so each is a
// project; the theme package is CSS only.
export const vitestConfig: Renderer = (ctx) => {
  const projects = pipe(
    workspaces(ctx),
    Arr.filter((w) => w.kind !== 'theme'),
    Arr.map((w) => w.dir),
  );
  return [
    owned(
      'vitest.config.ts',
      `import { defineConfig } from 'vitest/config';

// \`bun run test\` at the root runs every package as one Vitest Projects run.
// The task runner's per-package \`test\` tasks, which CI
// runs, run the same projects one package at a time, cached.
export default defineConfig({
  test: {
${tsArray('projects', projects, 2)}
  },
});
`,
    ),
  ];
};

const BUNFIG = `# Force a hoisted node_modules layout (one physical copy per package version)
# instead of bun's default isolated linker, which installs a package once per
# peer-dependency context under node_modules/.bun/.
#
# Expo needs it: className styling libraries (Uniwind) redirect user-code
# \`react-native\` imports to their own wrapper, whose \`require('react-native')\`
# resolves to a DIFFERENT physical copy under the isolated linker. React
# Native's NativeModules singletons then recurse across the two copies
# (RangeError: Maximum call stack size exceeded) at runtime.
# @see https://github.com/nativewind/react-native-css/issues/256
[install]
linker = "hoisted"
`;

export const bunfig: Generator = (ctx) => ({
  files: hasExpoProject(ctx.config) ? [owned('bunfig.toml', BUNFIG)] : [],
});
