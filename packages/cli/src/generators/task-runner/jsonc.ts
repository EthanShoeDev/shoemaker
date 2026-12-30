import { Array, Codegen, Predicate, Record, String } from 'effect';

// A JSONC tree with `//` comments above keys, for turbo.jsonc, nx.json and
// .vscode/*.json. oxfmt lays out the printed text.

export type Jsonc =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<Jsonc>
  | Commented
  | { readonly [key: string]: Jsonc | undefined };

export class Commented {
  constructor(
    readonly comment: string,
    readonly value: Jsonc,
  ) {}
}

// Renders `comment` (may span lines) as `//` lines above the key holding it.
export const commented = (comment: string, value: Jsonc) =>
  new Commented(comment, value);

export const isScalar = (
  value: Jsonc,
): value is string | number | boolean | null =>
  Predicate.isString(value) ||
  Predicate.isNumber(value) ||
  Predicate.isBoolean(value) ||
  Predicate.isNull(value);

export const isList = (value: Jsonc): value is ReadonlyArray<Jsonc> =>
  Array.isArray(value);

const commentLines = (comment: string) =>
  Array.join(
    Array.map(String.split(comment, '\n'), (line) => `// ${line}\n`),
    '',
  );

export const printJsonc = (value: Jsonc): string => {
  if (value instanceof Commented) {
    return `${commentLines(value.comment)}${printJsonc(value.value)}`;
  }

  if (isScalar(value)) return Codegen.literal(value);

  if (isList(value))
    return `[${Array.join(Array.map(value, printJsonc), ', ')}]`;

  const entries = Array.map(
    Record.toEntries(Record.filter(value, Predicate.isNotUndefined)),
    ([key, entry]) =>
      entry instanceof Commented
        ? `${commentLines(entry.comment)}${Codegen.literal(key)}: ${printJsonc(entry.value)}`
        : `${Codegen.literal(key)}: ${printJsonc(entry)}`,
  );

  return entries.length === 0 ? '{}' : `{\n${Array.join(entries, ',\n')}\n}`;
};
