import type { Context } from '@oxlint/plugins';

import { effectApplied } from './effect-calls.ts';
import type { FunctionNode } from './effect-calls.ts';

// The modules whose functions run the callbacks they are given as Effect code.
const EFFECTFUL = new Set(['Effect', 'Layer', 'Stream', 'Channel', 'Sink']);

/**
 * The Effect function a function is given to, as an argument or as a property
 * of an object argument: `Effect.gen(function* …)`, `Effect.map((x) => …)`,
 * `Effect.fn('name')(function* …)`, `Effect.try({ try: () => … })`.
 */
export const effectReceiver = (context: Context, fn: FunctionNode) => {
  const property =
    fn.parent?.type === 'Property' &&
    fn.parent.parent.type === 'ObjectExpression'
      ? fn.parent
      : undefined;

  const given = property === undefined ? fn : property.parent;
  const call = given.parent;

  if (call?.type !== 'CallExpression' || call.callee === given) {
    return undefined;
  }

  const effect = effectApplied(context, call);

  if (effect === undefined || !EFFECTFUL.has(effect.module)) return undefined;

  const key =
    property !== undefined &&
    !property.computed &&
    property.key.type === 'Identifier'
      ? property.key.name
      : undefined;

  return { ...effect, key };
};
