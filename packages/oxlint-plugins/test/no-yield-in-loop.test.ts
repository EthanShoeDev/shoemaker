import plugin from '../src/no-yield-in-loop.ts';
import { ruleOf, tester } from './rule-tester.ts';

const effect = "import { Effect } from 'effect';\n";

tester.run(
  'effect-loops/no-yield-in-loop',
  ruleOf(plugin, 'no-yield-in-loop'),
  {
    valid: [
      {
        name: 'Effect.forEach',
        code: `${effect}export const x = Effect.gen(function* () { return yield* Effect.forEach(items, load); });`,
      },
      {
        name: 'a plain generator',
        code: 'export function* walk() { for (const x of items) yield* x.children; }',
      },
      {
        name: 'the iterable of a for…of runs once',
        code: `${effect}export const x = Effect.gen(function* () { for (const x of yield* list) use(x); });`,
      },
      {
        name: 'a for loop init runs once',
        code: `${effect}export const x = Effect.gen(function* () { for (let i = yield* start; i < 3; i++) use(i); });`,
      },
      {
        name: 'a loop in a nested callback',
        code: `${effect}export const x = Effect.gen(function* () { const f = () => { for (const x of items) use(x); }; yield* run(f); });`,
      },
    ],
    invalid: [
      {
        name: 'for…of',
        code: `${effect}export const x = Effect.gen(function* () { for (const x of items) yield* load(x); });`,
        errors: [{ messageId: 'looped' }],
      },
      {
        name: 'while',
        code: `${effect}export const x = Effect.gen(function* () { while (more) yield* step; });`,
        errors: [{ messageId: 'looped' }],
      },
      {
        name: 'a for loop test',
        code: `${effect}export const x = Effect.gen(function* () { for (let i = 0; yield* more(i); i++) use(i); });`,
        errors: [{ messageId: 'looped' }],
      },
      {
        name: 'in an Effect.fn body',
        code: `${effect}export const x = Effect.fn('x')(function* (items: Array<string>) { for (const x of items) yield* load(x); });`,
        errors: [{ messageId: 'looped' }],
      },
    ],
  },
);
