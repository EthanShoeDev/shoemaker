import plugin from '../src/no-detached-effect-run.ts';
import { ruleOf, tester } from './rule-tester.ts';

const effect =
  "import { Array as Arr, Effect, Layer, ManagedRuntime } from 'effect';\n";

const named = "import { runPromise } from 'effect/Effect';\n";

tester.run(
  'detached-run/no-detached-effect-run',
  ruleOf(plugin, 'no-detached-effect-run'),
  {
    valid: [
      {
        name: 'a step of a pipeline in a generator',
        code: `${effect}export const x = Effect.gen(function* () { yield* listen(() => load.pipe(Effect.runPromise)); });`,
      },
      {
        name: 'a step of pipe() in a generator',
        code: `${effect}export const x = Effect.gen(function* () { yield* listen(() => pipe(load, Effect.runPromise)); });`,
      },
      {
        name: 'a key named like an import',
        code: `${effect}${named}export const x = Effect.sync(() => ({ runPromise: mine }));`,
      },
      {
        name: 'a method named like an import',
        code: `${effect}${named}export const x = Effect.sync(() => class { runPromise() {} });`,
      },
      {
        name: 'a type key named like an import',
        code: `${effect}${named}export const x = Effect.sync(() => { type T = { runPromise: () => void }; return one as T; });`,
      },
      {
        name: 'a pattern key named like an import',
        code: `${effect}${named}export const x = Effect.sync(() => { const { runPromise: go } = api; return go; });`,
      },
      {
        name: 'direct in a generator',
        code: `${effect}export const x = Effect.gen(function* () { yield* listen(() => Effect.runPromise(load)); });`,
      },
      {
        name: 'helper declared in a generator',
        code: `${effect}export const x = Effect.gen(function* () { const go = () => Effect.runPromise(load); yield* listen(go); });`,
      },
      {
        name: 'entry point',
        code: `${effect}const main = Effect.gen(function* () { yield* load; }); Effect.runPromise(main);`,
      },
      {
        name: 'value run at module level',
        code: `${effect}const config = Effect.runSync(load); export const x = Effect.gen(function* () { return config; });`,
      },
      {
        name: 'exported, not used here',
        code: `${effect}export const handler = () => Effect.runPromise(load);`,
      },
      {
        name: 'used outside Effects',
        code: `${effect}const handler = () => Effect.runPromise(load); export const x = [handler()];`,
      },
      {
        name: 'with services',
        code: `${effect}const serve = (services) => listen(() => Effect.runPromiseWith(services)(load)); export const x = Effect.gen(function* () { yield* serve(yield* Effect.context()); });`,
      },
      {
        name: 'managed runtime',
        code: `${effect}const runtime = ManagedRuntime.make(Layer.empty); const serve = () => runtime.runPromise(load); export const x = Effect.gen(function* () { serve(); });`,
      },
      {
        name: 'Arr.map callback',
        code: `${effect}export const x = Arr.map(xs, (y) => Effect.runSync(y));`,
      },
      {
        name: 'held by a layer',
        code: `${effect}export const x = Layer.succeed(Runner, { go: () => Effect.runPromise(load) });`,
      },
      {
        name: 'name held by a layer',
        code: `${effect}const go = () => Effect.runPromise(load); export const x = Layer.succeed(Runner, { go });`,
      },
      {
        name: 'not effect',
        code: `${effect}const Other = { runPromise: go }; const serve = () => Other.runPromise(load); export const x = Effect.gen(function* () { serve(); });`,
      },
    ],
    invalid: [
      {
        name: 'passed on in a generator',
        code: `${effect}export const x = Effect.gen(function* () { return Arr.map(effects, Effect.runSync); });`,
        errors: [{ messageId: 'callback' }],
      },
      {
        name: 'given to a function in a generator',
        code: `${effect}export const x = Effect.gen(function* () { yield* listen(Effect.runPromise); });`,
        errors: [{ messageId: 'callback' }],
      },
      {
        name: 'a named import in a callback',
        code: `${effect}${named}export const x = Effect.sync(() => runPromise(load));`,
        errors: [{ messageId: 'callback' }],
      },
      {
        name: 'a named import in a shorthand, once',
        code: `${effect}${named}export const x = Effect.sync(() => ({ runPromise }));`,
        errors: [{ messageId: 'callback' }],
      },
      {
        name: 'helper called from a generator',
        code: `${effect}const serve = () => listen(() => Effect.runPromise(load)); export const x = Effect.gen(function* () { yield* serve(); });`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'two hops',
        code: `${effect}const handler = () => Effect.runPromise(load); const start = () => listen(handler); export const x = Effect.gen(function* () { yield* start(); });`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'reused helper',
        code: `${effect}const serve = () => Effect.runFork(load); export const x = Effect.gen(function* () { serve(); serve(); });`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'function declaration',
        code: `${effect}function serve() { return Effect.runSync(load); } export const x = Effect.fnUntraced(function* () { return serve(); });`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'called in an Effect.sync',
        code: `${effect}const serve = () => Effect.runFork(load); export const x = Effect.sync(() => serve());`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'given to an Effect operator',
        code: `${effect}const serve = () => listen(() => Effect.runPromise(load)); export const x = Effect.flatMap(load, serve);`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'callback of flatMap',
        code: `${effect}export const x = Effect.flatMap(load, () => listen(() => Effect.runPromise(load)));`,
        errors: [{ messageId: 'callback' }],
      },
      {
        name: 'callback in options',
        code: `${effect}export const x = Effect.tryPromise({ try: () => Effect.runPromise(load), catch: String });`,
        errors: [{ messageId: 'callback' }],
      },
      {
        name: 'piped run',
        code: `${effect}const serve = () => listen(() => load.pipe(Effect.runPromise)); export const x = Effect.gen(function* () { yield* serve(); });`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'recursion',
        code: `${effect}const a = () => { b(); return Effect.runPromise(load); }; const b = () => a(); export const x = Effect.gen(function* () { b(); });`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'named import',
        code: `${effect}import { runPromise } from 'effect/Effect'; const serve = () => runPromise(load); export const x = Effect.gen(function* () { serve(); });`,
        errors: [{ messageId: 'named' }],
      },
      {
        name: 'a message that says where the function is used',
        code: `${effect}const serve = () => Effect.runPromise(load);\nexport const x = Effect.gen(function* () { serve(); });`,
        errors: [
          {
            message:
              '"serve" is used in an Effect (line 3), and `Effect.runPromise` runs apart from it: without its services, and not interrupted with it. Return the Effect instead, or where a Promise is needed take `Effect.context()` there and run with `Effect.runPromiseWith(services)`.',
          },
        ],
      },
    ],
  },
);
