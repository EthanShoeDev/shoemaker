import {
  Array,
  Effect,
  FileSystem,
  Option,
  Path,
  type PlatformError,
  Record,
  String,
} from 'effect';

// What one entry's files are and what they may import (design.md, decision 7).
export interface Entry {
  // Files of this entry: paths under `src`, or folders ending in `/`.
  readonly owns: ReadonlyArray<string>;
  readonly entries: ReadonlyArray<string>;
  // Packages, each with its subpaths where none is named.
  readonly packages: ReadonlyArray<string>;
}

export type Rules = Readonly<Record<string, Entry>>;

interface Import {
  readonly specifier: string;
  readonly typeOnly: boolean;
}

// The formatter leaves one form of each. `import { type A }` is no type-only
// import: under `verbatimModuleSyntax` the module is still loaded.
const STATIC =
  /^(?:import|export)\s+(type\s+)?(?:[\w*{][^'"]*?\sfrom\s+)?'([^']+)'/gmu;

const DYNAMIC = /\bimport\(\s*'([^']+)'/gu;

export const importsIn = (source: string): ReadonlyArray<Import> => [
  ...Array.map([...String.matchAll(STATIC)(source)], (match) => ({
    specifier: match[2] ?? '',
    typeOnly: match[1] !== undefined,
  })),
  ...Array.map([...String.matchAll(DYNAMIC)(source)], (match) => ({
    specifier: match[1] ?? '',
    typeOnly: false,
  })),
];

const ownerOf = (rules: Rules, file: string) =>
  Array.findFirst(Record.toEntries(rules), ([, entry]) =>
    Array.some(entry.owns, (owned) =>
      String.endsWith('/')(owned)
        ? String.startsWith(owned)(file)
        : file === owned,
    ),
  ).pipe(Option.map(([name]) => name));

// Every import an entry's files may not make, types included: a declaration
// file asks for them all the same. Follows relative imports from each entry.
export const violations = Effect.fnUntraced(function* (
  rules: Rules,
  root: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const found: Array<string> = [];

  // Takes the last file off the stack and returns the stack with the files it
  // imports pushed on.
  const visit = Effect.fnUntraced(function* (
    name: string,
    entry: Entry,
    seen: Set<string>,
    pending: ReadonlyArray<string>,
  ) {
    const file = pending.at(-1) ?? '';
    const next = pending.slice(0, -1);

    if (seen.has(file)) return next;
    seen.add(file);
    const owner = ownerOf(rules, file);

    if (Option.isNone(owner)) {
      found.push(`${file} belongs to no entry`);

      return next;
    }

    if (owner.value !== name && !entry.entries.includes(owner.value)) {
      found.push(`${name} reaches ${file} of ${owner.value}`);

      return next;
    }

    const source = yield* fs.readFileString(path.join(root, file));

    for (const { specifier } of importsIn(source)) {
      if (String.startsWith('.')(specifier)) {
        next.push(
          path.relative(
            root,
            path.resolve(root, path.dirname(file), specifier),
          ),
        );
      } else if (
        !Array.some(
          entry.packages,
          (allowed) =>
            specifier === allowed ||
            String.startsWith(`${allowed}/`)(specifier),
        )
      ) {
        found.push(`${name} reaches '${specifier}' in ${file}`);
      }
    }

    return next;
  });

  // Depth first from the entry's own file, until the stack is empty.
  const walk = (
    name: string,
    entry: Entry,
    seen: Set<string>,
    pending: ReadonlyArray<string>,
  ): Effect.Effect<void, PlatformError.PlatformError> =>
    pending.length === 0
      ? Effect.void
      : Effect.flatMap(visit(name, entry, seen, pending), (next) =>
          walk(name, entry, seen, next),
        );

  yield* Effect.forEach(
    Record.toEntries(rules),
    ([name, entry]) => walk(name, entry, new Set<string>(), [`${name}.ts`]),
    { concurrency: 1, discard: true },
  );

  return Array.dedupe(found);
});
