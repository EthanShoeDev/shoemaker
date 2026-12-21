// Flags `yield*` inside a loop of an Effect generator. A loop that yields runs
// its Effects one at a time and builds its result by hand; `Effect.forEach`
// says the same in one call, and runs them concurrently when asked.
//
// Provenance: inspired by Maple's maple/no-yield-in-loop
// (https://github.com/MapleTechLabs/maple). Maple's source is under FSL-1.1 and
// was not copied; this is written from the rule's description.
import { definePlugin, defineRule } from '@oxlint/plugins';
import type { ESTree } from '@oxlint/plugins';

import { effectReceiver } from './internal/effect-callbacks.ts';
import { isFunction } from './internal/effect-calls.ts';

/** Whether `child`, a direct child of `node`, runs once per iteration. */
const repeats = (node: ESTree.Node, child: ESTree.Node) => {
  if (node.type === 'ForStatement') return child !== node.init;

  if (node.type === 'ForOfStatement' || node.type === 'ForInStatement') {
    return child === node.body;
  }

  return node.type === 'WhileStatement' || node.type === 'DoWhileStatement';
};

const rule = defineRule({
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow `yield*` inside a loop of an Effect generator.',
    },
    messages: {
      looped:
        'Run the Effects of a collection with `Effect.forEach` (with `{ concurrency }` when they are independent), and a state loop with `Effect.loop` or `Effect.iterate`. A loop that stops early is `Effect.findFirst`, `Effect.whileLoop` or a recursive Effect; one that pages is `Stream.paginate`.',
    },
  },
  create(context) {
    return {
      YieldExpression(node) {
        if (!node.delegate) return;
        let child: ESTree.Node = node;
        let looped = false;

        for (
          let current: ESTree.Node | null = node.parent;
          current !== null;
          current = current.parent
        ) {
          if (isFunction(current)) {
            if (
              looped &&
              current.generator &&
              effectReceiver(context, current) !== undefined
            ) {
              context.report({ node, messageId: 'looped' });
            }

            return;
          }

          looped ||= repeats(current, child);
          child = current;
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: 'effect-loops' },
  rules: { 'no-yield-in-loop': rule },
});
