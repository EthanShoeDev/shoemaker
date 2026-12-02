// Fails when a workflow reads an Actions secret stacks/github.ts does not
// declare (stacks/actions-secrets.ts), naming it: every secret is set from
// Infisical by that stack, never by hand.
//
//   bun scripts/check-actions-secrets.ts   (or `bun run actions-secrets:check`)
import {
  Array as Arr,
  Effect,
  FileSystem,
  Path,
  Record as Rec,
  Schema,
  String as Str,
} from 'effect';

import { ACTIONS_SECRETS } from '../stacks/actions-secrets.ts';
import { undeclaredSecrets } from './lib/actions-secrets.ts';
import { repoRoot } from './lib/packages.ts';
import { runScript } from './lib/run.ts';

class UndeclaredSecrets extends Schema.TaggedError<
  UndeclaredSecrets,
  { readonly brand: unique symbol }
>()('UndeclaredSecrets', { message: Schema.String }) {}

const isWorkflow = (file: string) =>
  Str.endsWith('.yml')(file) || Str.endsWith('.yaml')(file);

const check = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const dir = path.join(root, '.github', 'workflows');
  const entries = yield* fs.readDirectory(dir);
  const read = yield* Effect.forEach(
    Arr.filter(entries, isWorkflow),
    (file) =>
      Effect.map(
        fs.readFileString(path.join(dir, file)),
        (text) => [`.github/workflows/${file}`, text] as const,
      ),
    { concurrency: 'unbounded' },
  );
  const undeclared = undeclaredSecrets(Rec.fromEntries(read), ACTIONS_SECRETS);
  if (Rec.isEmptyRecord(undeclared)) {
    yield* Effect.log(
      'Every secret the workflows read is declared in stacks/actions-secrets.ts.',
    );
    return;
  }
  const lines = Arr.map(
    Rec.toEntries(undeclared),
    ([file, names]) => `  ${file}: ${Arr.join(names, ', ')}`,
  );
  return yield* UndeclaredSecrets.make({
    message: Arr.join(
      [
        'Secrets read by workflows but not declared in stacks/actions-secrets.ts (stacks/github.ts sets them from Infisical):',
        ...lines,
      ],
      '\n',
    ),
  });
});

runScript(check);
