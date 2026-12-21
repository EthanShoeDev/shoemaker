import { Array, Effect, Option, Order, String } from 'effect';

import { hasDep } from '../checks/workspace.ts';
import { fail, globAll, listSome, manifestsOf, pass } from './shared.ts';
import type { DoctorCheck, Finding } from './types.ts';

interface Block {
  readonly prelude: string;
  readonly parent: string;
  readonly body: string;
}

// Every `{…}` block in a stylesheet with the selector or at-rule before it
// and the one it sits in. Enough of CSS for token files; comments go first.
const blocksOf = (source: string) => {
  const css = String.replaceAll(/\/\*[\s\S]*?\*\//gu, '')(source);
  const open: Array<{ readonly prelude: string; readonly start: number }> = [];
  const blocks: Array<Block> = [];
  let from = 0;

  for (let index = 0; index < css.length; index++) {
    const char = css[index];

    if (char === '{') {
      open.push({
        prelude: String.trim(String.slice(from, index)(css)),
        start: index + 1,
      });
      from = index + 1;
    } else if (char === '}') {
      const block = open.pop();

      if (block !== undefined) {
        blocks.push({
          prelude: block.prelude,
          parent: open.at(-1)?.prelude ?? '',
          body: String.slice(block.start, index)(css),
        });
      }

      from = index + 1;
    } else if (char === ';') {
      from = index + 1;
    }
  }

  return blocks;
};

const customProperties = (body: string) =>
  new Set(
    Array.map(
      [...String.matchAll(/(--[\w-]+)\s*:/gu)(body)],
      (match) => match[1] ?? '',
    ),
  );

const VARIANT = /^@variant\s+([\w-]+)$/u;

// `@variant <theme> { … }` blocks inside `:root`: Uniwind's theme syntax.
const themesOf = (blocks: ReadonlyArray<Block>) =>
  Array.flatMap(blocks, (block) => {
    const name = VARIANT.exec(block.prelude)?.[1];

    return name === undefined || block.parent !== ':root'
      ? []
      : [{ name, vars: customProperties(block.body) }];
  });

// Directives web Tailwind accepts and Uniwind cannot parse.
const WEB_ONLY = ['@plugin', '@source', '@custom-variant', '@config'];

const TOKENS = 'packages/theme/tokens.css';

const sorted = (values: Iterable<string>) => Array.sort(values, Order.String);

const tokenProblems = (path: string, source: string) => {
  const blocks = blocksOf(source);
  const themes = themesOf(blocks);
  const all = new Set(Array.flatMap(themes, (theme) => [...theme.vars]));
  const problems: Array<Finding> = [];

  for (const theme of themes) {
    const missing = sorted(
      Array.filter([...all], (name) => !theme.vars.has(name)),
    );

    if (missing.length > 0) {
      problems.push(
        fail(`${path}: theme ${theme.name} is missing ${listSome(missing)}`, {
          path,
          fix: `define ${listSome(missing)} in \`@variant ${theme.name}\`: Uniwind needs every theme to set the same variables`,
        }),
      );
    }
  }

  if (path !== TOKENS) return problems;

  const themeBlocks = Array.filter(blocks, (block) =>
    /^@theme\b/u.test(block.prelude),
  );

  const declared = new Set(
    Array.flatMap(themeBlocks, (block) => [...customProperties(block.body)]),
  );

  const undeclared = sorted(
    Array.filter([...all], (name) => !declared.has(name)),
  );

  if (undeclared.length > 0) {
    problems.push(
      fail(`${path}: ${listSome(undeclared)} not declared in @theme`, {
        path,
        fix: `add \`${undeclared[0] ?? '--color-x'}: unset;\` (and the rest) to @theme so web Tailwind generates their utilities`,
      }),
    );
  }

  const stripped = String.replaceAll(/\/\*[\s\S]*?\*\//gu, '')(source);

  const webOnly = Array.filter([...WEB_ONLY, 'source('], (directive) =>
    String.includes(directive)(stripped),
  );

  if (webOnly.length > 0) {
    problems.push(
      fail(
        `${path} uses ${Array.join(webOnly, ', ')}, which Uniwind cannot parse`,
        {
          path,
          fix: 'move web-only setup into a web app stylesheet; the shared tokens are compiled for React Native too',
        },
      ),
    );
  }

  return problems;
};

// Uniwind reports a theme missing a variable at bundle time, and an
// undeclared token has no utility on the web.
export const themeTokens: DoctorCheck = {
  id: 'theme-tokens',
  description:
    'Every theme variant sets the same tokens, and the shared tokens stay within what both web Tailwind and Uniwind parse',
  run: Effect.fnUntraced(function* (repo) {
    const files = yield* globAll(repo, ['apps/**/*.css', 'packages/**/*.css']);
    const findings: Array<Finding> = [];
    let themed = 0;

    yield* Effect.forEach(
      files,
      Effect.fnUntraced(function* (path) {
        const source = yield* repo.read(path);

        if (source === undefined) return;

        if (themesOf(blocksOf(source)).length === 0 && path !== TOKENS) return;
        themed++;
        findings.push(...tokenProblems(path, source));
      }),
      { concurrency: 1, discard: true },
    );

    if (themed === 0 || findings.length > 0) return findings;

    return [
      pass(
        `theme tokens consistent in ${themed} stylesheet${themed === 1 ? '' : 's'}`,
      ),
    ];
  }),
};

// Apps style with Tailwind on the web or Uniwind on native.
const STYLED_BY = ['tailwindcss', 'uniwind'];

export const themeImports: DoctorCheck = {
  id: 'theme-imports',
  description:
    'With a shared theme package, every Tailwind or Uniwind app imports its tokens',
  run: Effect.fnUntraced(function* (repo) {
    const manifests = yield* manifestsOf(repo);

    const theme = Array.findFirst(
      manifests,
      (manifest) => manifest.path === 'packages/theme/package.json',
    );

    if (Option.isNone(theme) || theme.value.pkg.name === undefined) return [];
    const name = theme.value.pkg.name;

    const apps = Array.filter(
      manifests,
      (manifest) =>
        String.startsWith('apps/')(manifest.dir) &&
        Array.some(STYLED_BY, (dep) => hasDep(manifest.pkg, dep)),
    );

    const findings: Array<Finding> = [];

    yield* Effect.forEach(
      apps,
      Effect.fnUntraced(function* (app) {
        const sheets = yield* repo.glob(`${app.dir}/**/*.css`);
        let imports = false;

        yield* Effect.forEach(
          sheets,
          Effect.fnUntraced(function* (sheet) {
            const source = yield* repo.read(sheet);

            if (
              source !== undefined &&
              (String.includes(`'${name}/`)(source) ||
                String.includes(`"${name}/`)(source))
            ) {
              imports = true;
            }
          }),
          { concurrency: 1, discard: true },
        );

        const native = hasDep(app.pkg, 'uniwind');
        const entry = native ? 'tokens.css' : 'web.css';

        if (!imports || !hasDep(app.pkg, name)) {
          findings.push(
            fail(`${app.dir} does not use the shared theme (${name})`, {
              path: app.path,
              fix: `add "${name}": "workspace:*" to its dependencies and \`@import '${name}/${entry}';\` after Tailwind${native ? ' and Uniwind' : ''} in its stylesheet`,
            }),
          );
        }
      }),
      { concurrency: 1, discard: true },
    );

    return findings.length > 0
      ? findings
      : [
          pass(
            `${apps.length} app${apps.length === 1 ? '' : 's'} share ${name}`,
          ),
        ];
  }),
};

export const themeChecks = [themeTokens, themeImports];
