import { Array as Arr, Option, Record as Rec, String as Str } from 'effect';

// `secrets.NAME` and `secrets['NAME']` in a workflow's expressions.
const SECRET_REFERENCE =
  /\bsecrets\s*(?:\.\s*([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\])/gu;

// Actions makes it for every run; nothing declares it.
const PROVIDED = ['GITHUB_TOKEN'];

export const secretsRead = (workflow: string) =>
  Arr.dedupe(
    Arr.getSomes(
      Arr.map(
        Arr.fromIterable(Str.matchAll(SECRET_REFERENCE)(workflow)),
        (match) => Option.fromNullishOr(match[1] ?? match[2]),
      ),
    ),
  );

// Each workflow file that reads a secret `declared` lacks, with those secrets.
export const undeclaredSecrets = (
  workflows: Readonly<Record<string, string>>,
  declared: ReadonlyArray<string>,
) =>
  Rec.filter(
    Rec.map(workflows, (text) =>
      Arr.sort(
        Arr.filter(
          secretsRead(text),
          (name) =>
            !Arr.contains(declared, name) && !Arr.contains(PROVIDED, name),
        ),
        Str.Order,
      ),
    ),
    Arr.isArrayNonEmpty,
  );
