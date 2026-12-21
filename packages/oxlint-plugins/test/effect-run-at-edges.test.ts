import plugin from '../src/effect-run-at-edges.ts';
import { ruleOf, tester } from './rule-tester.ts';

const effect = "import { Effect, ManagedRuntime, Stream } from 'effect';\n";
const bun = "import { BunRuntime } from '@effect/platform-bun';\n";
const named = "import { runPromise } from 'effect/Effect';\n";

tester.run(
  'effect-edges/effect-run-at-edges',
  ruleOf(plugin, 'effect-run-at-edges'),
  {
    valid: [
      {
        name: 'an Effect returned to its caller',
        code: `${effect}export const main = Effect.gen(function* () { yield* load; });`,
      },
      {
        name: 'a Stream run, which is an Effect',
        code: `${effect}export const all = Stream.runCollect(items);`,
      },
      {
        name: 'a key named like a run',
        code: `${effect}export const api = { runPromise: mine };`,
      },
    ],
    invalid: [
      {
        name: 'a direct run',
        code: `${effect}Effect.runPromise(main);`,
        errors: [{ messageId: 'run' }],
      },
      {
        name: 'a run passed to pipe',
        code: `${effect}main.pipe(Effect.runFork);`,
        errors: [{ messageId: 'run' }],
      },
      {
        name: 'a run inside a handler',
        code: `${effect}export const handler = () => Effect.runSync(load);`,
        errors: [{ messageId: 'run' }],
      },
      {
        name: 'a runtime made here',
        code: `${effect}const runtime = ManagedRuntime.make(layer);\nexport const go = () => runtime.runPromise(load);`,
        errors: [{ messageId: 'run' }],
      },
      {
        name: 'a runtime imported',
        code: "import { runtime } from './runtime.ts';\nexport const go = () => runtime.runPromiseExit(load);",
        errors: [{ messageId: 'run' }],
      },
      {
        name: 'runMain of a platform runtime',
        code: `${effect}${bun}main.pipe(BunRuntime.runMain);`,
        errors: [{ messageId: 'run' }],
      },
      {
        name: 'a run imported by name',
        code: `${named}runPromise(main);`,
        errors: [{ messageId: 'run' }],
      },
    ],
  },
);
