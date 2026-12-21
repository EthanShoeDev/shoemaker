// Flags `Effect.runPromise` and its siblings where an Effect is what calls
// them. The new run has a fiber of its own: it sees no service, logger or span
// of the Effect around it, and goes on when that one is interrupted.
//
// effecttsgo/run-effect-inside-effect reports a run that a generator calls or
// pipes into, and cannot see through a function's name. This one follows the
// name, as far as the file goes, and reads the callbacks of `Effect.*`,
// `Layer.*` and `Stream.*` too. What that rule reports is left to it.
import { definePlugin, defineRule } from '@oxlint/plugins';
import type { Context, ESTree, Variable } from '@oxlint/plugins';

import {
  effectApplied,
  effectMember,
  isFunction,
} from './internal/effect-calls.ts';

// Not `runPromiseWith`, which is given the services.
const RUN = /^run(?:Callback|Fork|Promise|PromiseExit|Sync|SyncExit)$/u;
const EFFECTFUL = new Set(['Effect', 'Layer', 'Stream']);

// These hold what they are given, and who calls it is not known.
const HOLDS = /^(?:as|provideService|succeed)$/u;

const rule = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow running an Effect detached from the Effect that calls it.',
    },
    messages: {
      callback:
        '`{{run}}` in a callback of `{{effect}}` runs apart from the Effect around it: without its services, and not interrupted with it. Return the Effect instead, or where a Promise is needed take `Effect.context()` and run with `{{run}}With(services)`.',
      named:
        '"{{name}}" is used in an Effect (line {{line}}), and `{{run}}` runs apart from it: without its services, and not interrupted with it. Return the Effect instead, or where a Promise is needed take `Effect.context()` there and run with `{{run}}With(services)`.',
    },
  },
  create(context) {
    const visit = (node: ESTree.Node) => {
      const member = effectMember(context, node);

      if (member?.module !== 'Effect' || !RUN.test(member.member)) return;
      const place = effectAround(context, node);

      if (place?.kind === 'generator' && isSeenByEffect(node)) return;
      const run = context.sourceCode.getText(node);

      if (place !== undefined) {
        context.report({
          node,
          messageId: 'callback',
          data: { run, effect: place.effect },
        });

        return;
      }

      const caller = callerOf(context, node);

      if (caller === undefined) return;
      context.report({
        node,
        messageId: 'named',
        data: { run, name: caller.name, line: String(caller.line) },
      });
    };

    return {
      MemberExpression: visit,
      // `import { runPromise } from 'effect/Effect'`.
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

/**
 * Whether `effecttsgo/run-effect-inside-effect` reports the run when it is in a
 * generator: called there, or a step of a pipeline. It misses one that is
 * passed on, as in `Arr.map(effects, Effect.runSync)`.
 */
const isSeenByEffect = (node: ESTree.Node) => {
  const { parent } = node;

  if (parent?.type !== 'CallExpression') return false;
  const { callee } = parent;

  if (callee === node) return true;
  const name = callee.type === 'MemberExpression' ? callee.property : callee;

  return name.type === 'Identifier' && name.name === 'pipe';
};

/**
 * The Effect call a function, or the name of one, is given to: as an argument,
 * or in an object of them.
 */
const receiverOf = (context: Context, fn: ESTree.Node) => {
  const given =
    fn.parent?.type === 'Property' &&
    fn.parent.parent.type === 'ObjectExpression'
      ? fn.parent.parent
      : fn;

  const call = given.parent;

  if (call?.type !== 'CallExpression' || call.callee === given) {
    return undefined;
  }

  const effect = effectApplied(context, call);

  return effect !== undefined &&
    EFFECTFUL.has(effect.module) &&
    !HOLDS.test(effect.member)
    ? context.sourceCode.getText(call.callee)
    : undefined;
};

/** The Effect whose code holds the node: a generator's, or else a callback's. */
const effectAround = (context: Context, start: ESTree.Node) => {
  let callback: string | undefined;
  let node = start.parent;

  while (node !== null) {
    const effect = isFunction(node) ? receiverOf(context, node) : undefined;

    if (effect !== undefined) {
      if (isFunction(node) && node.generator) {
        return { kind: 'generator', effect } as const;
      }

      callback ??= effect;
    }

    node = node.parent;
  }

  return callback === undefined
    ? undefined
    : ({ kind: 'callback', effect: callback } as const);
};

/** The names of the functions that hold the node, the innermost first. */
const namesAround = (context: Context, start: ESTree.Node) => {
  const names: Array<Variable> = [];
  let node = start.parent;

  while (node !== null) {
    if (isFunction(node)) {
      const declaration =
        node.parent?.type === 'VariableDeclarator' ? node.parent : node;

      names.push(
        ...context.sourceCode
          .getDeclaredVariables(declaration)
          // A function declares its parameters too.
          .filter(({ defs }) =>
            defs.some(
              (def) => def.node === declaration && def.type !== 'Parameter',
            ),
          ),
      );
    }

    node = node.parent;
  }

  return names;
};

/** The named function an Effect uses to get to the node, and where it does. */
const callerOf = (context: Context, start: ESTree.Node) => {
  const seen = new Set<Variable>();
  const queue = namesAround(context, start);

  for (const variable of queue) {
    if (seen.has(variable)) continue;
    seen.add(variable);

    for (const reference of variable.references) {
      if (!reference.isRead()) continue;
      const { identifier } = reference;

      if (
        receiverOf(context, identifier) !== undefined ||
        effectAround(context, identifier) !== undefined
      ) {
        return { name: variable.name, line: identifier.loc.start.line };
      }

      queue.push(...namesAround(context, identifier));
    }
  }

  return undefined;
};

export default definePlugin({
  meta: { name: 'detached-run' },
  rules: { 'no-detached-effect-run': rule },
});
