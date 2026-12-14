import { Array, Option, Record, String } from 'effect';

// `secrets.NAME` and `secrets['NAME']` in a workflow's expressions.
const SECRET_REFERENCE =
  /\bsecrets\s*(?:\.\s*([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\])/gu;

// Actions makes it for every run; nothing declares it.
const PROVIDED = ['GITHUB_TOKEN'];

export const secretsRead = (workflow: string) =>
  Array.dedupe(
    Array.getSomes(
      Array.map(
        Array.fromIterable(String.matchAll(SECRET_REFERENCE)(workflow)),
        (match) => Option.fromNullishOr(match[1] ?? match[2]),
      ),
    ),
  );

// Each workflow file that reads a secret `declared` lacks, with those secrets.
export const undeclaredSecrets = (
  workflows: Readonly<Record<string, string>>,
  declared: ReadonlyArray<string>,
) =>
  Record.filter(
    Record.map(workflows, (text) =>
      Array.sort(
        Array.filter(
          secretsRead(text),
          (name) =>
            !Array.contains(declared, name) && !Array.contains(PROVIDED, name),
        ),
        String.Order,
      ),
    ),
    Array.isArrayNonEmpty,
  );
