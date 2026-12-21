// Checks out distilled's code generator and fetches Grafana's API documents,
// the inputs `generate.ts` reads. Both land in the gitignored `.cache/`.
//
//   bun distilled-grafana/scripts/prepare.ts
import { NodeRuntime, NodeServices } from '@effect/platform-node';
import * as Arr from 'effect/Array';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as HttpClient from 'effect/http/HttpClient';
import * as Path from 'effect/Path';
import * as ChildProcess from 'effect/process/ChildProcess';
import * as ChildProcessSpawner from 'effect/process/ChildProcessSpawner';
import * as Rec from 'effect/Record';
import * as Schema from 'effect/Schema';

import {
  CODEGEN_DIR,
  DISTILLED_COMMIT,
  DISTILLED_DIR,
  GRAFANA_REF,
  SPECS,
  SPECS_DIR,
  specFile,
} from './paths.ts';

class CommandFailed extends Schema.TaggedError<
  CommandFailed,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/distilled-grafana/scripts/prepare/CommandFailed', {
  command: Schema.String,
  exitCode: Schema.Finite,
}) {}

class CodegenVersionMismatch extends Schema.TaggedError<
  CodegenVersionMismatch,
  { readonly brand: unique symbol }
>()(
  'shoemaker-alchemy/distilled-grafana/scripts/prepare/CodegenVersionMismatch',
  {
    codegen: Schema.String,
    installed: Schema.String,
  },
) {
  override get message() {
    return `distilled ${DISTILLED_COMMIT} is core ${this.codegen}, but ${this.installed} is installed. Point DISTILLED_COMMIT in scripts/paths.ts at the commit that released ${this.installed}.`;
  }
}

const Manifest = Schema.fromJsonString(
  Schema.Struct({ version: Schema.String }),
);

const git = Effect.fn(function* (args: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const exitCode = yield* spawner.exitCode(
    ChildProcess.make('git', args, { stdout: 'inherit', stderr: 'inherit' }),
  );

  if (Number(exitCode) !== 0) {
    return yield* CommandFailed.make({
      command: Arr.join(['git', ...args], ' '),
      exitCode: Number(exitCode),
    });
  }
});

const coreVersion = Effect.fn(function* (manifest: string) {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs.readFileString(manifest);
  const { version } = yield* Schema.decodeEffect(Manifest)(text);

  return version;
});

// distilled publishes no generator (`@distilled.cloud/dev` is private), so it
// runs from a checkout of the commit that released the installed core: the
// generated code calls core, and a newer generator can emit what an older
// core lacks.
const checkoutDistilled = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  if (!(yield* fs.exists(path.join(DISTILLED_DIR, '.git')))) {
    yield* git([
      'clone',
      '--filter=blob:none',
      '--no-checkout',
      'https://github.com/alchemy-run/distilled.git',
      DISTILLED_DIR,
    ]);
  }

  yield* git([
    '-C',
    DISTILLED_DIR,
    'fetch',
    '--quiet',
    'origin',
    DISTILLED_COMMIT,
  ]);
  yield* git([
    '-C',
    DISTILLED_DIR,
    'checkout',
    '--quiet',
    '--detach',
    DISTILLED_COMMIT,
  ]);

  const codegen = yield* coreVersion(
    path.join(DISTILLED_DIR, 'packages/core/package.json'),
  );

  const installed = yield* coreVersion(
    path.join(
      import.meta.dirname,
      '../../node_modules/@distilled.cloud/core/package.json',
    ),
  );

  if (codegen !== installed) {
    return yield* CodegenVersionMismatch.make({ codegen, installed });
  }
});

// Grafana's own per-version documents, pinned by tag. A running instance
// serves only the legacy `/api` document, so these come from the repository.
const fetchSpecs = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
  yield* fs.makeDirectory(SPECS_DIR, { recursive: true });
  yield* Effect.forEach(
    Rec.values(SPECS),
    (file) =>
      client
        .get(
          `https://raw.githubusercontent.com/grafana/grafana/${GRAFANA_REF}/${file}`,
        )
        .pipe(
          Effect.flatMap((response) => response.text),
          Effect.flatMap((text) => fs.writeFileString(specFile(file), text)),
          Effect.tap(() => Console.log(`fetched ${file} at ${GRAFANA_REF}`)),
        ),
    { concurrency: 4 },
  );
});

const makeCodegenRoot = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(CODEGEN_DIR, { recursive: true });
  yield* fs.writeFileString(path.join(CODEGEN_DIR, 'package.json'), '{}\n');
});

Effect.all([checkoutDistilled, fetchSpecs, makeCodegenRoot], {
  concurrency: 1,
}).pipe(
  Effect.provide([NodeServices.layer, FetchHttpClient.layer]),
  NodeRuntime.runMain,
);
