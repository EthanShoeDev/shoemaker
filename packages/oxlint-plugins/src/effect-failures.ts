// Keeps failures in the error channel, where the type shows them and
// `catchTag` can handle them: no defects made on purpose (`die`, `orDie`), no
// `throw` in Effect code, and no `try` statements.
//
// Provenance: inspired by Maple's maple/no-effect-die, maple/no-effect-or-die,
// maple/no-throw-in-effect and maple/no-try-catch
// (https://github.com/MapleTechLabs/maple). Maple's source is under FSL-1.1 and
// was not copied; these are written from the rules' descriptions.
import { definePlugin, defineRule } from '@oxlint/plugins';
import type { Context, ESTree } from '@oxlint/plugins';

import { effectReceiver } from './internal/effect-callbacks.ts';
import { effectMember, isFunction } from './internal/effect-calls.ts';

const DIES = new Set(['Effect', 'Stream', 'Channel', 'Sink']);
const OR_DIES = new Set(['Effect', 'Layer', 'Stream', 'Channel']);

/** Reports `module.member` wherever it is used: called, or passed as a value. */
const memberRule = (
  matches: (module: string, member: string) => boolean,
  description: string,
  message: string,
) =>
  defineRule({
    meta: {
      type: 'problem',
      docs: { description },
      messages: { found: message },
    },
    create(context) {
      const visit = (node: ESTree.Node) => {
        const found = effectMember(context, node);

        if (found === undefined || !matches(found.module, found.member)) {
          return;
        }

        context.report({
          node,
          messageId: 'found',
          data: { name: context.sourceCode.getText(node) },
        });
      };

      return {
        MemberExpression: visit,
        // `import { orDie } from 'effect/Effect'`.
        ImportSpecifier(node) {
          for (const { references } of context.sourceCode.getDeclaredVariables(
            node,
          )) {
            for (const reference of references) {
              if (reference.isRead()) visit(reference.identifier);
            }
          }
        },
      };
    },
  });

const DEFECT =
  'A defect hides the failure from the error type, so no caller can see or handle it. Fail with a typed error (a `Schema.TaggedError`), even for a state that should not happen, or handle the failure here.';

const noEffectDie = memberRule(
  (module, member) => DIES.has(module) && member === 'die',
  'Disallow `Effect.die`, which turns a failure into a defect.',
  `\`{{name}}\` makes a defect. ${DEFECT}`,
);

const noEffectOrDie = memberRule(
  (module, member) => OR_DIES.has(module) && member.startsWith('orDie'),
  'Disallow `orDie`, which turns every typed failure into a defect.',
  `\`{{name}}\` turns every typed failure into a defect. ${DEFECT}`,
);

/** Whether a function is where `Effect.try`/`tryPromise` captures a throw. */
const isTryBody = (context: Context, fn: ESTree.Node) => {
  if (!isFunction(fn)) return false;
  const receiver = effectReceiver(context, fn);

  return (
    receiver?.module === 'Effect' &&
    (receiver.member === 'try' || receiver.member === 'tryPromise') &&
    (receiver.key === undefined || receiver.key === 'try')
  );
};

const noThrowInEffect = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow `throw` inside Effect generators and the callbacks Effect functions run.',
    },
    messages: {
      thrown:
        'A `throw` in Effect code becomes a defect the error type cannot show. Fail instead: `return yield* new MyError({ … })` with a `Schema.TaggedError`, or `Effect.fail(…)`.',
    },
  },
  create(context) {
    return {
      ThrowStatement(node) {
        let current: ESTree.Node | null = node.parent;

        while (current !== null) {
          if (isFunction(current)) {
            if (isTryBody(context, current)) return;

            if (effectReceiver(context, current) !== undefined) {
              context.report({ node, messageId: 'thrown' });

              return;
            }
          }

          current = current.parent;
        }
      },
    };
  },
});

const noTryCatch = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        "Disallow `try` statements in favour of Effect's typed error channel.",
    },
    messages: {
      tried:
        'Use the typed error channel instead of `try`: `Effect.try`/`Effect.tryPromise` with a `catch` that maps to a `Schema.TaggedError`, and `Effect.ensuring`/`acquireRelease` for what `finally` did.',
    },
  },
  create(context) {
    return {
      TryStatement(node) {
        context.report({ node, messageId: 'tried' });
      },
    };
  },
});

export default definePlugin({
  meta: { name: 'effect-failures' },
  rules: {
    'no-effect-die': noEffectDie,
    'no-effect-or-die': noEffectOrDie,
    'no-throw-in-effect': noThrowInEffect,
    'no-try-catch': noTryCatch,
  },
});
