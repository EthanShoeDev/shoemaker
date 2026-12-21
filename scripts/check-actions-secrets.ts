// Fails when a workflow reads an Actions secret infra/github.run.ts does not
// declare (infra/actions-secrets.ts), naming it: every secret is set from
// Infisical by that stack, never by hand.
//
//   bun scripts/check-actions-secrets.ts   (or `bun run actions-secrets:check`)
import {
  Array,
  Console,
  Effect,
  FileSystem,
  Path,
  Record,
  Schema,
  String,
} from 'effect';

import { ACTIONS_SECRETS } from '../infra/actions-secrets.ts';
import { undeclaredSecrets } from './lib/actions-secrets.ts';
import { repoRoot } from './lib/packages.ts';
import { runScript } from './lib/run.ts';

class UndeclaredSecrets extends Schema.TaggedError<
  UndeclaredSecrets,
  { readonly brand: unique symbol }
>()('shoemaker-monorepo/scripts/check-actions-secrets/UndeclaredSecrets', {
  message: Schema.String,
}) {}

const check = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* repoRoot;
  const dir = path.join(root, '.github', 'workflows');
  const entries = yield* fs.readDirectory(dir);

  const read = yield* Effect.forEach(
    Array.filter(
      entries,
      (file) => String.endsWith('.yml')(file) || String.endsWith('.yaml')(file),
    ),
    (file) =>
      Effect.map(
        fs.readFileString(path.join(dir, file)),
        (text) => [`.github/workflows/${file}`, text] as const,
      ),
    { concurrency: 'unbounded' },
  );

  const undeclared = undeclaredSecrets(
    Record.fromEntries(read),
    ACTIONS_SECRETS,
  );

  if (Record.isEmptyRecord(undeclared)) {
    yield* Console.log(
      'Every secret the workflows read is declared in infra/actions-secrets.ts.',
    );

    return;
  }

  const lines = Array.map(
    Record.toEntries(undeclared),
    ([file, names]) => `  ${file}: ${Array.join(names, ', ')}`,
  );

  return yield* UndeclaredSecrets.make({
    message: Array.join(
      [
        'Secrets read by workflows but not declared in infra/actions-secrets.ts (infra/github.run.ts sets them from Infisical):',
        ...lines,
      ],
      '\n',
    ),
  });
});

runScript(check);
