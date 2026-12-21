import { Array, String, TextDiff } from 'effect';

import type { Action, Plan, PlannedFile } from './plan.ts';

export interface Style {
  readonly red: (text: string) => string;
  readonly green: (text: string) => string;
  readonly yellow: (text: string) => string;
  readonly cyan: (text: string) => string;
  readonly dim: (text: string) => string;
  readonly bold: (text: string) => string;
}

const ansi = (code: number) => (text: string) =>
  `\u001B[${code}m${text}\u001B[0m`;

export const makeStyle = (colors: boolean): Style => {
  const plain = (text: string) => text;

  return colors
    ? {
        red: ansi(31),
        green: ansi(32),
        yellow: ansi(33),
        cyan: ansi(36),
        dim: ansi(2),
        bold: ansi(1),
      }
    : {
        red: plain,
        green: plain,
        yellow: plain,
        cyan: plain,
        dim: plain,
        bold: plain,
      };
};

const ORDER: ReadonlyArray<Action> = [
  'create',
  'update',
  'conflict',
  'untracked',
  'unchanged',
  'skip',
];

const COLOR: Readonly<Record<Action, keyof Style>> = {
  create: 'green',
  update: 'cyan',
  conflict: 'red',
  untracked: 'yellow',
  unchanged: 'dim',
  skip: 'dim',
};

export const countActions = (plan: Plan) => {
  const counts: Record<Action, number> = {
    create: 0,
    update: 0,
    unchanged: 0,
    conflict: 0,
    untracked: 0,
    skip: 0,
  };

  for (const file of plan.files) counts[file.action] += 1;

  return counts;
};

// One line per file that needs attention, then the totals. Unchanged and
// skipped files are only counted unless `verbose`, except a skip with a
// reason (a seed the user deleted), which is worth a line.
export const renderSummary = (
  plan: Plan,
  style: Style,
  options: { readonly verbose?: boolean } = {},
) => {
  const lines: Array<string> = Array.map(
    plan.kindChanges,
    ({ app, from, to }) =>
      `  ${style.yellow('kind     ')} ${app}${style.dim(` - ${from} to ${to}: starter files nobody edited are replaced`)}`,
  );

  for (const action of ORDER) {
    const quiet = action === 'unchanged' || action === 'skip';
    const label = style[COLOR[action]](String.padEnd(9)(action));

    const shown = Array.filter(
      plan.files,
      (f) =>
        f.action === action &&
        (!quiet || options.verbose === true || f.reason !== undefined),
    );

    for (const file of shown) {
      const note = file.forced === true ? ' (forced)' : '';

      const reason =
        file.reason !== undefined && file.forced !== true
          ? style.dim(` - ${file.reason}`)
          : '';

      lines.push(`  ${label} ${file.path}${note}${reason}`);
    }
  }

  for (const removed of plan.removed) {
    lines.push(
      `  ${style.red('remove   ')} ${removed}${style.dim(' - no longer generated; untouched since shoemaker wrote it')}`,
    );
  }

  for (const orphan of plan.orphans) {
    lines.push(
      `  ${style.dim('orphan   ')} ${orphan}${style.dim(' - no longer generated; left in place')}`,
    );
  }

  const counts = countActions(plan);

  const totals = Array.join(
    [
      ...Array.map(
        Array.filter(ORDER, (action) => counts[action] > 0),
        (action) => `${counts[action]} ${action}`,
      ),
      ...(plan.removed.length > 0 ? [`${plan.removed.length} remove`] : []),
    ],
    ', ',
  );

  lines.push(totals === '' ? 'Nothing to sync.' : totals);

  return Array.join(lines, '\n');
};

export const renderDiff = (file: PlannedFile, style: Style) => {
  const edits = TextDiff.lines(file.before ?? '', file.after);

  const diff = TextDiff.unified(edits, {
    fromFile: file.before === undefined ? '/dev/null' : `a/${file.path}`,
    toFile: `b/${file.path}`,
    context: 3,
  });

  const styled = Array.map(String.split(String.trimEnd(diff), '\n'), (line) =>
    String.startsWith('+++')(line) || String.startsWith('---')(line)
      ? style.bold(line)
      : String.startsWith('@@')(line)
        ? style.cyan(line)
        : String.startsWith('+')(line)
          ? style.green(line)
          : String.startsWith('-')(line)
            ? style.red(line)
            : line,
  );

  return Array.join(styled, '\n');
};

// Diffs for updates and for what blocked files would become. New files are
// already listed in the summary; their full text only with `verbose`.
export const renderDiffs = (
  plan: Plan,
  style: Style,
  options: { readonly verbose?: boolean } = {},
) =>
  Array.join(
    Array.map(
      Array.filter(
        plan.files,
        (f) =>
          (f.action === 'create' && options.verbose === true) ||
          f.action === 'update' ||
          f.action === 'conflict' ||
          f.action === 'untracked',
      ),
      (f) => renderDiff(f, style),
    ),
    '\n\n',
  );
