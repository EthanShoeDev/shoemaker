import plugin from '../src/effect-failures.ts';
import { ruleOf, tester } from './rule-tester.ts';

const effect = "import { Effect, Layer, Option } from 'effect';\n";

tester.run('effect-failures/no-effect-die', ruleOf(plugin, 'no-effect-die'), {
  valid: [
    {
      name: 'a typed failure',
      code: `${effect}export const x = Effect.fail(new Missing());`,
    },
    { name: 'a die not from effect', code: 'export const x = process.die();' },
  ],
  invalid: [
    {
      name: 'Effect.die',
      code: `${effect}export const x = Effect.die('no');`,
      errors: [{ messageId: 'found' }],
    },
    {
      name: 'die imported by name',
      code: "import { die } from 'effect/Effect';\nexport const x = die('no');",
      errors: [{ messageId: 'found' }],
    },
  ],
});

tester.run(
  'effect-failures/no-effect-or-die',
  ruleOf(plugin, 'no-effect-or-die'),
  {
    valid: [
      {
        name: 'a mapped error',
        code: `${effect}export const x = load.pipe(Effect.mapError(toMine));`,
      },
      {
        name: 'Option.getOrThrow is another rule',
        code: `${effect}export const x = Option.getOrThrow(o);`,
      },
    ],
    invalid: [
      {
        name: 'Effect.orDie in a pipe',
        code: `${effect}export const x = load.pipe(Effect.orDie);`,
        errors: [{ messageId: 'found' }],
      },
      {
        name: 'Layer.orDie',
        code: `${effect}export const x = Layer.orDie(live);`,
        errors: [{ messageId: 'found' }],
      },
    ],
  },
);

tester.run(
  'effect-failures/no-throw-in-effect',
  ruleOf(plugin, 'no-throw-in-effect'),
  {
    valid: [
      {
        name: 'outside Effect code',
        code: 'export const parse = (s: string) => { if (s === "") throw new Error("empty"); return s; };',
      },
      {
        name: "Effect.try's callback",
        code: `${effect}export const x = Effect.try({ try: () => { throw boom; }, catch: toMine });`,
      },
      {
        name: "Effect.tryPromise's callback, through a Promise",
        code: `${effect}export const x = Effect.tryPromise(() => new Promise(() => { throw boom; }));`,
      },
    ],
    invalid: [
      {
        name: 'in a generator',
        code: `${effect}export const x = Effect.gen(function* () { throw new Error('no'); });`,
        errors: [{ messageId: 'thrown' }],
      },
      {
        name: 'in an operator callback',
        code: `${effect}export const x = load.pipe(Effect.map((v) => { if (!v) throw new Error('no'); return v; }));`,
        errors: [{ messageId: 'thrown' }],
      },
      {
        name: 'in an Effect.fn body',
        code: `${effect}export const x = Effect.fn('x')(function* () { throw new Error('no'); });`,
        errors: [{ messageId: 'thrown' }],
      },
      {
        name: "in Effect.try's catch",
        code: `${effect}export const x = Effect.try({ try: run, catch: () => { throw boom; } });`,
        errors: [{ messageId: 'thrown' }],
      },
    ],
  },
);

tester.run('effect-failures/no-try-catch', ruleOf(plugin, 'no-try-catch'), {
  valid: [
    { name: 'Effect.try', code: `${effect}export const x = Effect.try(run);` },
  ],
  invalid: [
    {
      name: 'try/catch',
      code: 'try { run(); } catch { recover(); }',
      errors: [{ messageId: 'tried' }],
    },
    {
      name: 'try/finally',
      code: 'try { run(); } finally { close(); }',
      errors: [{ messageId: 'tried' }],
    },
  ],
});
