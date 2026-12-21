import { Array, Effect, Option, Record, Schema, String } from 'effect';

import { formatContent, formatFiles } from './format.ts';
import { matchesAny } from './glob.ts';
import { sha256 } from './hash.ts';
import {
  canonicalJson,
  droppedEntries,
  keepRaisedVersions,
  maskVersions,
  mergeJson,
  ownedPointers,
  ownedProjection,
  parseJsonObject,
  renderJson,
  ownedTree,
} from './json.ts';
import { LOCK_PATH, type Lock, type LockEntry } from './lock.ts';
import {
  insertRegions,
  isMarkdown,
  regionBodies,
  regionIds,
  replaceRegions,
} from './regions.ts';
import type { Repo } from './repo.ts';
import {
  type FileStrategy,
  GeneratedFile,
  type RenderedFile,
} from './types.ts';

// - create: missing on disk.
// - update: differs, and disk still matches the lock baseline (safe).
// - unchanged: disk already holds the generated result.
// - conflict: differs and was hand-edited since the baseline (or a managed
//   file lost or duplicated a region / a json-merge file is not JSON / a
//   json-merge file with no baseline would lose list entries, or a seed that
//   moved is still at its former path; --force overrides neither of those).
// - untracked: differs and has no baseline (a repo being adopted).
// - skip: a seed file that already exists, or that shoemaker wrote and the
//   user deleted.
export type Action =
  | 'create'
  | 'update'
  | 'unchanged'
  | 'conflict'
  | 'untracked'
  | 'skip';

export interface PlannedFile {
  readonly path: string;
  readonly strategy: FileStrategy;
  readonly action: Action;
  readonly before: string | undefined;
  // What shoemaker writes (for conflict/untracked: what it would write).
  readonly after: string;
  readonly executable: boolean;
  readonly generated: RenderedFile;
  readonly reason?: string;
  // A conflict/untracked file `--force` turned into an update.
  readonly forced?: boolean;
}

// An app whose kind in the config differs from the one in the lock.
export interface KindChange {
  readonly app: string;
  readonly from: string;
  readonly to: string;
}

export interface Plan {
  readonly files: ReadonlyArray<PlannedFile>;
  // In the lock but no longer generated. Left on disk, dropped from the lock.
  readonly orphans: ReadonlyArray<string>;
  // In the lock but no longer generated, untouched since shoemaker wrote them:
  // an app's old kind's files, and any under a `prune` glob. Deleted, and
  // dropped from the lock.
  readonly removed: ReadonlyArray<string>;
  readonly kindChanges: ReadonlyArray<KindChange>;
  // Each app's kind, for the next lock; undefined when the caller gave none.
  readonly apps?: Readonly<Record<string, string>>;
}

export interface PlanOptions {
  // Globs whose conflicts/untracked files take the generated version.
  readonly force?: ReadonlyArray<string>;
  // Each app's kind in the config, by name.
  readonly apps?: Readonly<Record<string, string>>;
  // Globs of folders shoemaker fills: a file there it no longer generates is
  // deleted, unless someone edited it.
  readonly prune?: ReadonlyArray<string>;
}

const kindChangesOf = (
  lock: Lock | undefined,
  apps: Readonly<Record<string, string>> | undefined,
): ReadonlyArray<KindChange> =>
  Array.flatMap(Record.toEntries(apps ?? {}), ([app, to]) => {
    const from = lock?.apps?.[app];

    return from === undefined || from === to ? [] : [{ app, from, to }];
  });

// The kind change of the app whose folder holds `path`, if it has one.
const kindChangeAt = (path: string, changes: ReadonlyArray<KindChange>) =>
  Array.findFirst(changes, ({ app }) =>
    String.startsWith(`apps/${app}/`)(path),
  );

const describeChange = ({ app, from, to }: KindChange) =>
  `${app} changed kind from ${from} to ${to}`;

const toLf = String.replaceAll('\r\n', '\n');

// A CRLF checkout (core.autocrlf) is hashed as LF, and an edit shoemaker makes
// to it keeps CRLF, so line endings alone are never drift.
const usesCrlf = (text: string) =>
  Option.exists(
    String.indexOf('\n')(text),
    (eol) => eol > 0 && text[eol - 1] === '\r',
  );

const withEol = (text: string, crlf: boolean) =>
  crlf ? String.replaceAll('\n', '\r\n')(toLf(text)) : text;

const regionOptions = (path: string) => ({ fences: isMarkdown(path) });

// What a fingerprint covers besides whole files: the region ids (managed) or
// owned key pointers (json-merge) of `file`. The lock records it, so a later
// generator that owns more (or fewer) keys or regions does not make the file
// look hand-edited.
export const ownedSet = (file: RenderedFile) => {
  switch (file.strategy) {
    case 'owned':
    case 'seed': {
      return undefined;
    }

    case 'managed': {
      return regionIds(toLf(file.content), regionOptions(file.path));
    }

    case 'json-merge': {
      return ownedPointers(file.json);
    }
  }
};

// The recorded set, or for locks written before sets were recorded, the
// generated file the set is derived from.
export type Scope =
  | { readonly owned: ReadonlyArray<string> }
  | { readonly generated: RenderedFile };

// The owned-key tree a json-merge fingerprint projects the file onto.
const ownedTreeOf = (scope: Scope) => {
  if ('owned' in scope) return ownedTree(scope.owned);

  return GeneratedFile.$is('Merge')(scope.generated)
    ? scope.generated.json
    : {};
};

// What the lock records per strategy, so hand edits can be told apart from
// shoemaker's own writes: the whole file for owned/seed, only the region bodies
// for managed, only the owned keys for json-merge, minus their dependency
// and package versions (a repo may raise those; see keepRaisedVersions).
export const fingerprint = Effect.fnUntraced(function* (
  strategy: FileStrategy,
  path: string,
  content: string,
  scope: Scope,
  // `dependencies`: the package's own version unmasked; `exact`: nothing
  // masked. Older locks hashed that way.
  versions: 'masked' | 'dependencies' | 'exact' = 'masked',
) {
  const text = toLf(content);

  switch (strategy) {
    case 'owned':
    case 'seed': {
      return sha256(text);
    }

    case 'managed': {
      const bodies = regionBodies(text, regionOptions(path));

      const ids =
        'owned' in scope ? scope.owned : (ownedSet(scope.generated) ?? []);

      const canonical = yield* canonicalJson(
        Array.map(ids, (id) => [id, bodies.get(id) ?? null]),
      );

      return sha256(canonical);
    }

    case 'json-merge': {
      const existing = parseJsonObject(text);

      if (existing === undefined) return sha256(text);
      const projection = ownedProjection(existing, ownedTreeOf(scope));

      const canonical = yield* canonicalJson(
        versions === 'exact'
          ? projection
          : maskVersions(projection, { own: versions === 'masked' }),
      );

      return sha256(canonical);
    }
  }
});

// The baseline for `written`, as shoemaker wrote it from `file`.
export const lockEntry = Effect.fnUntraced(function* (
  file: RenderedFile,
  written: string,
) {
  const owned = ownedSet(file);

  const sha = yield* fingerprint(file.strategy, file.path, written, {
    owned: owned ?? [],
  });

  return owned === undefined
    ? ({ strategy: file.strategy, sha256: sha } satisfies LockEntry)
    : ({ strategy: file.strategy, sha256: sha, owned } satisfies LockEntry);
});

interface Desired {
  readonly after: string;
  // Set when the file cannot be merged: always a conflict.
  readonly problem?: string;
}

const renderFormatted = Effect.fnUntraced(function* (
  path: string,
  value: Schema.Json,
) {
  const text = yield* renderJson(value);

  return yield* formatContent(path, text);
});

const desired = Effect.fnUntraced(function* (
  file: RenderedFile,
  disk: string | undefined,
  baseline: LockEntry | undefined,
) {
  if (disk === undefined) {
    if (file.strategy !== 'json-merge') {
      return { after: file.content } satisfies Desired;
    }

    const after = yield* renderFormatted(file.path, file.json);

    return { after } satisfies Desired;
  }

  const crlf = usesCrlf(disk);

  switch (file.strategy) {
    case 'owned':
    case 'seed': {
      return { after: withEol(file.content, crlf) } satisfies Desired;
    }

    case 'managed': {
      const options = regionOptions(file.path);

      const { content, missing, duplicates } = replaceRegions(
        toLf(disk),
        file.content,
        options,
      );

      // Text outside regions is the user's, so even --force only adds the
      // missing regions. A region the baseline had was removed by hand (a
      // conflict); one it lacked is new in this version and simply added.
      const after = withEol(
        insertRegions(content, file.content, missing, options),
        crlf,
      );

      const known =
        baseline?.strategy === 'managed' ? baseline.owned : undefined;

      const lost = Array.filter(
        missing,
        (id) => known === undefined || known.includes(id),
      );

      if (duplicates.length > 0) {
        return {
          after,
          problem: `shoemaker region(s) appear more than once: ${Array.join(duplicates, ', ')}; keep one copy of each`,
        } satisfies Desired;
      }

      return lost.length === 0
        ? ({ after } satisfies Desired)
        : ({
            after,
            problem: `missing shoemaker region(s): ${Array.join(lost, ', ')}`,
          } satisfies Desired);
    }

    case 'json-merge': {
      const existing = parseJsonObject(disk);

      if (existing === undefined) {
        const after = yield* renderFormatted(file.path, file.json);

        return { after, problem: 'not a JSON object' } satisfies Desired;
      }

      const merged = yield* renderFormatted(
        file.path,
        mergeJson(existing, keepRaisedVersions(file.json, existing)),
      );

      return { after: withEol(merged, crlf) } satisfies Desired;
    }
  }
});

// Why a file that differs from the generated result cannot simply be updated.
// `current` holds every fingerprint the disk content could match its baseline
// by.
const blocker = (
  problem: string | undefined,
  baseline: LockEntry | undefined,
  current: ReadonlyArray<string>,
) => {
  if (problem !== undefined) {
    return { action: 'conflict', reason: problem } as const;
  }

  if (baseline === undefined) {
    return {
      action: 'untracked',
      reason: 'exists but shoemaker has no baseline for it',
    } as const;
  }

  if (!current.includes(baseline.sha256)) {
    return {
      action: 'conflict',
      reason: 'edited since the last sync',
    } as const;
  }

  return undefined;
};

// List entries a json-merge write would drop from a file shoemaker has no
// baseline for. json-merge promises to leave the user's content alone, and
// with no baseline every entry is the user's, so shoemaker reports the clash
// instead of shortening the list, even under --force. Owned files are
// shoemaker's whole, so --force replacing them is the point.
const droppedByAdoption = (
  file: RenderedFile,
  disk: string,
  after: string,
  baseline: LockEntry | undefined,
) => {
  if (baseline !== undefined || file.strategy !== 'json-merge') return [];
  const before = parseJsonObject(toLf(disk));
  const next = parseJsonObject(toLf(after));

  return before === undefined || next === undefined
    ? []
    : droppedEntries(before, next);
};

const SHOWN = 3;

const droppedReason = Effect.fnUntraced(function* (
  dropped: ReadonlyArray<{
    readonly pointer: string;
    readonly entry: Schema.Json;
  }>,
) {
  const shown = yield* Effect.forEach(
    dropped.slice(0, SHOWN),
    ({ pointer, entry }) =>
      Effect.map(canonicalJson(entry), (text) => `${pointer}: ${text}`),
    { concurrency: 1 },
  );

  const more =
    dropped.length > SHOWN ? ` and ${dropped.length - SHOWN} more` : '';

  return `would drop list entries shoemaker did not write (${Array.join(shown, ', ')}${more}); --force never drops them, so remove them by hand first`;
});

const formerPathsOf = (file: GeneratedFile): ReadonlyArray<string> =>
  GeneratedFile.$is('Text')(file) ? (file.formerPaths ?? []) : [];

// A seed that moved keeps the baseline of its former path, so one the user
// deleted stays deleted at the new path too.
const withMovedSeeds = (
  lock: Lock | undefined,
  generated: ReadonlyArray<GeneratedFile>,
): Lock | undefined => {
  if (lock === undefined) return undefined;
  const files: Record<string, LockEntry> = { ...lock.files };

  for (const file of generated) {
    for (const former of formerPathsOf(file)) {
      const entry = files[former];

      if (entry === undefined) continue;
      files[file.path] ??= entry;
      Reflect.deleteProperty(files, former);
    }
  }

  return { ...lock, files };
};

const classify = Effect.fnUntraced(function* (
  file: RenderedFile,
  repo: Repo,
  lock: Lock | undefined,
  options: PlanOptions,
  changes: ReadonlyArray<KindChange>,
) {
  const disk = yield* repo.read(file.path);
  const baseline = lock?.files[file.path];

  const base = {
    path: file.path,
    strategy: file.strategy,
    before: disk,
    executable: GeneratedFile.$is('Text')(file) && file.executable === true,
    generated: file,
  };

  const { after, problem } = yield* desired(file, disk, baseline);

  // The first former path still on disk decides.
  const moved =
    disk === undefined
      ? yield* Effect.findFirst(formerPathsOf(file), (former) =>
          Effect.map(repo.read(former), (source) => source !== undefined),
        )
      : Option.none<string>();

  if (Option.isSome(moved)) {
    return {
      ...base,
      after,
      action: 'conflict',
      reason: `moved: run \`git mv ${moved.value} ${file.path}\`, then sync again; --force never writes a second copy`,
    } satisfies PlannedFile;
  }

  const change = Option.getOrUndefined(kindChangeAt(file.path, changes));

  // The app changed kind, so its starter files are the new kind's: replace
  // the ones nobody edited, even ones the user deleted.
  if (file.strategy === 'seed' && change !== undefined) {
    if (disk === undefined) {
      return { ...base, after, action: 'create' } satisfies PlannedFile;
    }

    if (after === disk) {
      return { ...base, after, action: 'unchanged' } satisfies PlannedFile;
    }

    const current = yield* fingerprint('seed', file.path, disk, {
      generated: file,
    });

    if (current === baseline?.sha256) {
      return {
        ...base,
        after,
        action: 'update',
        reason: describeChange(change),
      } satisfies PlannedFile;
    }

    const forced = matchesAny(file.path, options.force ?? []);

    const conflict = {
      ...base,
      after,
      action: 'conflict',
      reason: `edited, and ${describeChange(change)}: --force to take the new kind's version`,
    } satisfies PlannedFile;

    return forced
      ? ({ ...conflict, action: 'update', forced } satisfies PlannedFile)
      : conflict;
  }

  if (disk === undefined) {
    // shoemaker wrote this seed before, so its absence is the user's choice.
    if (file.strategy === 'seed' && baseline?.strategy === 'seed') {
      return {
        ...base,
        after: '',
        action: 'skip',
        reason: 'deleted by user',
      } satisfies PlannedFile;
    }

    // Any other file shoemaker wrote and the user deleted: re-creating it
    // silently would undo the deletion on every sync.
    if (baseline !== undefined && !matchesAny(file.path, options.force ?? [])) {
      return {
        ...base,
        after,
        action: 'conflict',
        reason:
          'deleted by user: add it to `unmanaged` in shoemaker.config.ts to keep it deleted, or --force to restore it',
      } satisfies PlannedFile;
    }

    return { ...base, after, action: 'create' } satisfies PlannedFile;
  }

  if (file.strategy === 'seed') {
    return { ...base, after: disk, action: 'skip' } satisfies PlannedFile;
  }

  if (problem === undefined && after === disk) {
    return { ...base, after, action: 'unchanged' } satisfies PlannedFile;
  }

  // shoemaker owned the whole file last time and owns only regions now. Its
  // unmarked copy is no region, so merging would report every region missing
  // and keep the old body beside the new one: replace the file instead.
  if (file.strategy === 'managed' && baseline?.strategy === 'owned') {
    const managed = withEol(file.content, usesCrlf(disk));

    if (sha256(toLf(disk)) === baseline.sha256) {
      return {
        ...base,
        after: managed,
        action: 'update',
        reason: 'shoemaker now manages only its regions',
      } satisfies PlannedFile;
    }

    const forced = matchesAny(file.path, options.force ?? []);

    const conflict = {
      ...base,
      after: managed,
      action: 'conflict',
      reason:
        'edited since the last sync, and shoemaker now manages only its regions: --force to write the new file, then add your lines back outside the regions',
    } satisfies PlannedFile;

    return forced
      ? ({ ...conflict, action: 'update', forced } satisfies PlannedFile)
      : conflict;
  }

  const dropped = droppedByAdoption(file, disk, after, baseline);

  if (dropped.length > 0) {
    const reason = yield* droppedReason(dropped);

    return {
      ...base,
      after,
      action: 'conflict',
      reason,
    } satisfies PlannedFile;
  }

  const scope =
    baseline?.owned !== undefined && baseline.strategy === file.strategy
      ? { owned: baseline.owned }
      : { generated: file };

  // Locks written before versions were masked hashed them exactly, and
  // before the package version was masked, hashed it exactly.
  const current = yield* Effect.forEach(
    file.strategy === 'json-merge'
      ? (['masked', 'dependencies', 'exact'] as const)
      : (['masked'] as const),
    (versions) => fingerprint(file.strategy, file.path, disk, scope, versions),
    { concurrency: 1 },
  );

  const blocked = blocker(problem, baseline, current);

  if (blocked === undefined) {
    return { ...base, after, action: 'update' } satisfies PlannedFile;
  }

  const forced = matchesAny(file.path, options.force ?? []);

  const held = {
    ...base,
    after,
    action: blocked.action,
    reason: blocked.reason,
  } satisfies PlannedFile;

  return forced
    ? ({ ...held, action: 'update', forced } satisfies PlannedFile)
    : held;
});

export const makePlan = Effect.fnUntraced(function* (
  repo: Repo,
  generated: ReadonlyArray<GeneratedFile>,
  previous: Lock | undefined,
  options: PlanOptions = {},
) {
  const lock = withMovedSeeds(previous, generated);
  const formatted = yield* formatFiles(generated);
  const kindChanges = kindChangesOf(lock, options.apps);

  const files: ReadonlyArray<PlannedFile> = yield* Effect.forEach(
    formatted,
    (file) => classify(file, repo, lock, options, kindChanges),
    { concurrency: 16 },
  );

  const paths = new Set(Array.map(files, (f) => f.path));
  const orphans: Array<string> = [];
  const removed: Array<string> = [];

  yield* Effect.forEach(
    Record.keys(lock?.files ?? {}),
    Effect.fnUntraced(function* (path) {
      if (paths.has(path) || path === LOCK_PATH) return;
      const entry = lock?.files[path];
      const whole = entry?.strategy === 'seed' || entry?.strategy === 'owned';

      const prunable =
        Option.isSome(kindChangeAt(path, kindChanges)) ||
        matchesAny(path, options.prune ?? []);

      if (whole && prunable) {
        const disk = yield* repo.read(path);

        if (disk !== undefined && sha256(toLf(disk)) === entry.sha256) {
          removed.push(path);

          return;
        }
      }

      orphans.push(path);
    }),
    { concurrency: 1, discard: true },
  );

  const plan = { files, orphans, removed, kindChanges } satisfies Plan;

  return options.apps === undefined
    ? plan
    : ({ ...plan, apps: options.apps } satisfies Plan);
});

export const isWrite = (file: PlannedFile) =>
  file.action === 'create' || file.action === 'update';

// Whether applying the plan changes anything on disk.
export const changesDisk = (plan: Plan) =>
  Array.some(plan.files, isWrite) || plan.removed.length > 0;

export const isBlocked = (file: PlannedFile) =>
  file.action === 'conflict' || file.action === 'untracked';

// The lock after applying `plan`: written and unchanged files get a fresh
// baseline; blocked files keep whatever baseline they had. A skipped seed
// keeps the baseline of what shoemaker wrote and gets none otherwise: content
// the user wrote is never recorded as shoemaker's.
export const nextLock = Effect.fnUntraced(function* (
  previous: Lock | undefined,
  plan: Plan,
  cliVersion: string,
) {
  const files: Record<string, LockEntry> = {};

  const lock = withMovedSeeds(
    previous,
    Array.map(plan.files, (file) => file.generated),
  );

  yield* Effect.forEach(
    plan.files,
    Effect.fnUntraced(function* (file) {
      const old = lock?.files[file.path];

      if (file.action === 'skip') {
        if (old !== undefined) {
          files[file.path] = { sha256: old.sha256, strategy: 'seed' };
        }

        return;
      }

      if (isBlocked(file)) {
        if (old !== undefined) files[file.path] = old;

        return;
      }

      files[file.path] = yield* lockEntry(file.generated, file.after);
    }),
    { concurrency: 1, discard: true },
  );

  return {
    cliVersion,
    ...lockedApps(previous, plan),
    files,
  } satisfies Lock;
});

// The config's kinds, except that an app keeps its old kind while one of
// its starter files is blocked by the change, so the next sync still sees
// the change and reports the file again.
const lockedApps = (previous: Lock | undefined, plan: Plan) => {
  const apps = plan.apps ?? previous?.apps;

  if (apps === undefined) return {};

  const pending = Array.filter(plan.kindChanges, ({ app }) =>
    Array.some(
      plan.files,
      (file) => isBlocked(file) && String.startsWith(`apps/${app}/`)(file.path),
    ),
  );

  return {
    apps: {
      ...apps,
      ...Record.fromEntries(Array.map(pending, ({ app, from }) => [app, from])),
    },
  };
};
