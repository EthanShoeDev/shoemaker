import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as SchemaTransformation from 'effect/SchemaTransformation';
import * as Str from 'effect/String';

import { Client, type ExecOptions, type ExecResult } from '../client.ts';
import { quote } from '../internal/quote.ts';
import { StepFailed, type StepError } from '../recipe.ts';

export type StepExec = (
  command: string,
  options?: ExecOptions,
) => Effect.Effect<ExecResult, StepError>;

/** The session's `exec`, from context. */
export const clientExec: Effect.Effect<StepExec, never, Client> = Effect.map(
  Client,
  (client) => client.exec,
);

/** Fail the step unless the command exited 0. */
export const succeeded = (
  step: { kind: string; name: string },
  command: string,
  result: ExecResult,
): Effect.Effect<ExecResult, StepFailed> =>
  result.code === 0
    ? Effect.succeed(result)
    : Effect.fail(
        StepFailed.make({
          message: `${step.kind}[${step.name}]: command exited ${result.code}${
            Str.trim(result.stderr) === '' ? '' : `: ${Str.trim(result.stderr)}`
          }`,
          kind: step.kind,
          step: step.name,
          command,
          code: result.code,
          stdout: result.stdout,
          stderr: result.stderr,
        }),
      );

/** Run a command and fail the step unless it exits 0. */
export const runOrFail = Effect.fn(function* (
  step: { kind: string; name: string },
  command: string,
  options?: ExecOptions,
) {
  const run = yield* clientExec;
  const result = yield* run(command, options);

  return yield* succeeded(step, command, result);
});

/** `"0644"`, `"644"` and `0o644` as one number. */
export const parseMode = (mode: string | number) =>
  Predicate.isNumber(mode) ? mode : Number.parseInt(mode, 8);

/** As `chmod` takes it and `stat -c %a` prints it. */
export const formatMode = (mode: string | number) =>
  Str.padStart(parseMode(mode).toString(8), 3, '0');

export interface Ownership {
  mode?: string | number | undefined;
  owner?: string | undefined;
  group?: string | undefined;
}

export interface Inspected {
  type: 'file' | 'directory' | 'other';
  mode: number;
  owner: string;
  group: string;
  /** For a regular file, when asked for. */
  checksum?: string | undefined;
}

/**
 * Print `MISSING`, or the path's type and ownership (and checksum). Any other
 * failure — permission denied, a refused read — exits non-zero, so an
 * unreadable path never reads as missing.
 */
export const inspectScript = (path: string, withChecksum = false) =>
  Arr.join(
    [
      `p=${quote(path)}`,
      `if ! out=$(LC_ALL=C stat -c '%F|%a %U %G' -- "$p" 2>&1); then`,
      `  case "$out" in *"No such file or directory"*) echo MISSING; exit 0 ;; esac`,
      `  echo "$out" >&2; exit 1`,
      `fi`,
      `echo "$out"`,
      ...(withChecksum
        ? [
            `if [ -f "$p" ]; then sum=$(sha256sum -- "$p") || exit; echo "\${sum%% *}"; fi`,
          ]
        : []),
    ],
    '\n',
  );

export const parseInspected = (stdout: string): Inspected | undefined => {
  const [first, checksum] = Str.split(Str.trim(stdout), '\n');

  if (first === 'MISSING') return undefined;
  const [type, rest = ''] = Str.split(first, '|');
  const [mode, owner = '', group = ''] = Str.split(rest, ' ');

  const inspected: Inspected = {
    type:
      type === 'regular file' || type === 'regular empty file'
        ? 'file'
        : type === 'directory'
          ? 'directory'
          : 'other',
    mode: parseMode(mode),
    owner,
    group,
  };

  if (checksum !== undefined) inspected.checksum = checksum;

  return inspected;
};

/** Inspect a path, failing the step when it cannot be read. */
export const inspect = (
  step: { kind: string; name: string },
  path: string,
  options: { sudo?: boolean | undefined; checksum?: boolean | undefined } = {},
) =>
  Effect.map(
    runOrFail(step, inspectScript(path, options.checksum), {
      sudo: options.sudo,
    }),
    (result) => parseInspected(result.stdout),
  );

/** The declared ownership that differs from what is on disk. */
export const ownershipDiff = (wanted: Ownership, actual: Inspected) => {
  const current: Record<string, string> = {};
  const desired: Record<string, string> = {};

  if (wanted.mode !== undefined && parseMode(wanted.mode) !== actual.mode) {
    current.mode = formatMode(actual.mode);
    desired.mode = formatMode(wanted.mode);
  }

  if (wanted.owner !== undefined && wanted.owner !== actual.owner) {
    current.owner = actual.owner;
    desired.owner = wanted.owner;
  }

  if (wanted.group !== undefined && wanted.group !== actual.group) {
    current.group = actual.group;
    desired.group = wanted.group;
  }

  return { current, desired, differs: Rec.keys(desired).length > 0 };
};

/** Ownership as a report shows it: the mode in octal. */
interface DeclaredOwnership {
  mode?: string;
  owner?: string;
  group?: string;
}

export const declaredOwnership = (wanted: Ownership) => {
  const declared: DeclaredOwnership = {};

  if (wanted.mode !== undefined) declared.mode = formatMode(wanted.mode);

  if (wanted.owner !== undefined) declared.owner = wanted.owner;

  if (wanted.group !== undefined) declared.group = wanted.group;

  return declared;
};

export const ownershipCommands = (path: string, wanted: Ownership) => [
  ...(wanted.mode === undefined
    ? []
    : [`chmod ${formatMode(wanted.mode)} ${quote(path)}`]),
  ...(wanted.owner === undefined && wanted.group === undefined
    ? []
    : [
        `chown ${wanted.owner ?? ''}${wanted.group === undefined ? '' : `:${wanted.group}`} ${quote(path)}`,
      ]),
];

export const parentOf = (path: string) =>
  Str.slice(
    0,
    Math.max(
      Option.getOrElse(Str.lastIndexOf('/')(path), () => -1),
      0,
    ),
  )(path) || '/';

export interface WriteOptions extends Ownership {
  /**
   * Replace the file by renaming a temp file over it (a new inode). Off, the
   * file is rewritten in place, which a file bind-mounted into a container
   * needs.
   * @default false
   */
  atomic?: boolean | undefined;
  /**
   * Run on the staged copy before it lands, `%s` replaced by its path. A
   * non-zero exit leaves the destination untouched.
   */
  validate?: string | undefined;
}

/**
 * Write stdin to `path`: stage next to it, validate, land, then chmod/chown.
 * An atomic replace first copies the existing file's mode and owner onto the
 * staged copy (a new file gets `0666 & ~umask`), since `mktemp` creates it
 * 0600.
 */
export const writeScript = (path: string, options: WriteOptions) => {
  const dest = quote(path);

  return Arr.join(
    [
      'set -e',
      `mkdir -p ${quote(parentOf(path))}`,
      `t=$(mktemp ${quote(`${parentOf(path)}/.alchemy.XXXXXX`)})`,
      `trap 'rm -f "$t"' EXIT`,
      'cat > "$t"',
      ...(options.validate === undefined
        ? []
        : [Str.replaceAll('%s', '"$t"')(options.validate)]),
      ...(options.atomic === true
        ? [
            `if [ -e ${dest} ]; then`,
            `  chmod --reference=${dest} "$t"`,
            `  chown --reference=${dest} "$t" 2>/dev/null || true`,
            'else',
            `  chmod "$(printf '%o' $((0666 & ~$(umask))))" "$t"`,
            'fi',
            `mv -f "$t" ${dest}`,
          ]
        : [
            // A declared mode is applied below; close the umask so a new file
            // is never readable by others before that.
            ...(options.mode === undefined ? [] : ['umask 077']),
            `cat "$t" > ${dest}`,
          ]),
      ...ownershipCommands(path, options),
    ],
    '\n',
  );
};

const KeyValues = Schema.String.pipe(
  Schema.decodeTo(
    Schema.Record(Schema.String, Schema.String),
    SchemaTransformation.splitKeyValue({
      separator: '\n',
      trim: true,
      keepEmptyValues: true,
    }),
  ),
);

/** The `key=value` lines of a command's output, as a record. */
// oxlint-disable-next-line indirection/no-needless-indirection -- keeps the one reason for decoding synchronously in one place
export const keyValues = (output: string) =>
  // oxlint-disable-next-line effecttsgo/schema-sync -- the codec reads any string, so it cannot throw
  Schema.decodeSync(KeyValues)(output);
