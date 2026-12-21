import { Array, Record, String } from 'effect';

import type { ShoemakerConfig } from './schema.ts';

// Renders `shoemaker.config.ts` in oxfmt's style (single quotes, trailing
// commas, printWidth 80), so a formatter run is a no-op. Objects always
// expand; string arrays stay on one line when they fit.

const PRINT_WIDTH = 80;

const quote = (value: string) => {
  // oxfmt picks the quote needing fewer escapes, single on a tie.
  const singles = String.split(value, "'").length;
  const doubles = String.split(value, '"').length;
  const q = doubles < singles ? '"' : "'";

  const escaped = String.replaceAll(
    '\n',
    '\\n',
  )(String.replaceAll(q, `\\${q}`)(String.replaceAll('\\', '\\\\')(value)));

  return `${q}${escaped}${q}`;
};

// One `key: value,` property line (or block) at `indent`.
type Line = (indent: string) => string;

// A key oxfmt leaves bare, or quotes (a package name like `@effect/vitest`).
const keyOf = (key: string) =>
  /^[A-Za-z_$][\w$]*$/u.test(key) ? key : quote(key);

// A string too long for the line moves under its key, as oxfmt breaks it.
const prop =
  (key: string, value: string): Line =>
  (indent) => {
    const line = `${indent}${keyOf(key)}: ${quote(value)},`;

    return line.length <= PRINT_WIDTH
      ? line
      : `${indent}${keyOf(key)}:\n${indent}  ${quote(value)},`;
  };

const bool =
  (key: string, value: boolean): Line =>
  (indent) =>
    `${indent}${keyOf(key)}: ${globalThis.String(value)},`;

const object =
  (key: string | undefined, lines: ReadonlyArray<Line>): Line =>
  (indent) => {
    const head = key === undefined ? indent : `${indent}${key}: `;
    const inner = `${indent}  `;

    const body = Array.join(
      Array.map(lines, (line) => line(inner)),
      '\n',
    );

    return `${head}{\n${body}\n${indent}},`;
  };

const strings =
  (key: string, values: ReadonlyArray<string>): Line =>
  (indent) => {
    const head = `${indent}${key}: `;
    const inline = `[${Array.join(Array.map(values, quote), ', ')}]`;

    if (values.length === 0 || head.length + inline.length + 1 <= PRINT_WIDTH) {
      return `${head}${inline},`;
    }

    const items = Array.map(values, (value) => `${indent}  ${quote(value)},`);

    return `${head}[\n${Array.join(items, '\n')}\n${indent}],`;
  };

const objects =
  (key: string, items: ReadonlyArray<ReadonlyArray<Line>>): Line =>
  (indent) => {
    const head = `${indent}${key}: `;

    if (items.length === 0) return `${head}[],`;
    const inner = `${indent}  `;

    const rendered = Array.map(items, (lines) =>
      object(undefined, lines)(inner),
    );

    return `${head}[\n${Array.join(rendered, '\n')}\n${indent}],`;
  };

// Field order follows the schema so diffs between renders stay small.
const configLines = (config: ShoemakerConfig): ReadonlyArray<Line> => [
  prop('name', config.name),
  prop('scope', config.scope),
  prop('description', config.description),
  objects(
    'apps',
    Array.map(config.apps, (app) => [
      prop('name', app.name),
      prop('kind', app.kind),
      ...(app.api === undefined ? [] : [prop('api', app.api)]),
      ...(app.androidRelease === undefined
        ? []
        : [
            object('androidRelease', [
              prop('package', app.androidRelease.package),
            ]),
          ]),
      ...(app.rendering === undefined
        ? []
        : [prop('rendering', app.rendering)]),
      ...(app.domain === undefined ? [] : [prop('domain', app.domain)]),
      ...(app.runtime === undefined ? [] : [prop('runtime', app.runtime)]),
    ]),
  ),
  objects(
    'packages',
    Array.map(config.packages, (pkg) => [
      prop('name', pkg.name),
      prop('kind', pkg.kind),
      ...(pkg.api === undefined ? [] : [prop('api', pkg.api)]),
    ]),
  ),
  prop('taskRunner', config.taskRunner),
  ...(config.testRunner === undefined
    ? []
    : [prop('testRunner', config.testRunner)]),
  prop('secrets', config.secrets),
  object(
    'infra',
    config.infra.kind === 'alchemy'
      ? [
          prop('kind', config.infra.kind),
          prop('deploy', config.infra.deploy),
          prop('state', config.infra.state),
          ...(config.infra.providers === undefined
            ? []
            : [strings('providers', config.infra.providers)]),
          ...(config.infra.infisicalProject === undefined
            ? []
            : [prop('infisicalProject', config.infra.infisicalProject)]),
          ...(config.infra.profile === undefined
            ? []
            : [prop('profile', config.infra.profile)]),
          ...(config.infra.scripts === undefined
            ? []
            : [bool('scripts', config.infra.scripts)]),
          ...(config.infra.agentsMayRun === undefined
            ? []
            : [bool('agentsMayRun', config.infra.agentsMayRun)]),
          ...(config.infra.ci === undefined
            ? []
            : [
                object('ci', [
                  ...(config.infra.ci.forge === undefined
                    ? []
                    : [prop('forge', config.infra.ci.forge)]),
                  prop('repository', config.infra.ci.repository),
                  ...(config.infra.ci.forge === 'gitea' ||
                  config.infra.ci.previews === undefined
                    ? []
                    : [bool('previews', config.infra.ci.previews)]),
                ]),
              ]),
        ]
      : [prop('kind', config.infra.kind)],
  ),
  prop('ci', config.ci),
  object('features', [
    bool('changesets', config.features.changesets),
    bool('agents', config.features.agents),
    bool('vscode', config.features.vscode),
    ...(config.features.openspec === undefined
      ? []
      : [bool('openspec', config.features.openspec)]),
    ...(config.features.agentToolingSync === undefined
      ? []
      : [bool('agentToolingSync', config.features.agentToolingSync)]),
  ]),
  ...(config.ignore === undefined ? [] : [strings('ignore', config.ignore)]),
  ...(config.checks === undefined
    ? []
    : [
        objects(
          'checks',
          Array.map(config.checks, (check) => [
            prop('check', check.check),
            ...(check.fix === undefined ? [] : [prop('fix', check.fix)]),
            ...(check.inputs === undefined
              ? []
              : [strings('inputs', check.inputs)]),
          ]),
        ),
      ]),
  ...(config.versions === undefined
    ? []
    : [
        object(
          'versions',
          Array.map(Record.toEntries(config.versions), ([name, spec]) =>
            prop(name, spec),
          ),
        ),
      ]),
  ...(config.skills === undefined
    ? []
    : [
        object(
          'skills',
          Array.map(Record.toEntries(config.skills), ([name, on]) =>
            bool(name, on),
          ),
        ),
      ]),
  strings('nixPackages', config.nixPackages),
  strings('unmanaged', config.unmanaged),
  ...(config.wiki === undefined
    ? []
    : [
        object('wiki', [
          prop('hosting', config.wiki.hosting),
          ...(config.wiki.visibility === undefined
            ? []
            : [prop('visibility', config.wiki.visibility)]),
          ...(config.wiki.domain === undefined
            ? []
            : [prop('domain', config.wiki.domain)]),
        ]),
      ]),
];

// An `apps` / `packages` entry: multi-line as in renderConfigFile (with its
// trailing comma), or inline for a one-line array.
export const renderEntry = (
  entry: { readonly name: string; readonly kind: string },
  indent: string,
) =>
  object(undefined, [prop('name', entry.name), prop('kind', entry.kind)])(
    indent,
  );

export const renderInlineEntry = (entry: {
  readonly name: string;
  readonly kind: string;
}) => `{ name: ${quote(entry.name)}, kind: ${quote(entry.kind)} }`;

export const renderConfigFile = (config: ShoemakerConfig) =>
  Array.join(
    [
      "import { defineConfig } from 'shoemaker/config';",
      '',
      'export default defineConfig({',
      ...Array.map(configLines(config), (line) => line('  ')),
      '});',
      '',
    ],
    '\n',
  );
