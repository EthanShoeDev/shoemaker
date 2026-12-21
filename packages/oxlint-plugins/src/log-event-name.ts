// A log line names its event, lowercase and dotted (`auth.account_create_failed`),
// and carries its values as fields (`Effect.annotateLogs`), so a query finds
// every occurrence by its name and reads the values without parsing a sentence.
//
// Provenance: a house default in Kit Langton's Effect skill
// (https://skills.kitlangton.com), which no published rule enforces.
import { definePlugin, defineRule } from '@oxlint/plugins';
import type { ESTree } from '@oxlint/plugins';

import { effectMember } from './internal/effect-calls.ts';

const LOGS = new Set([
  'log',
  'logInfo',
  'logWarning',
  'logError',
  'logDebug',
  'logTrace',
  'logFatal',
]);

const EVENT = /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+$/u;

const HOW =
  'Name the event, lowercase and dotted (`area.what_happened`, like `auth.account_create_failed`); put its values in `Effect.annotateLogs({ … })` and a cause in the second argument.';

const rule = defineRule({
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Require an Effect log to name its event with a lowercase dotted string literal.',
    },
    messages: {
      sentence: `\`{{text}}\` is not an event name. ${HOW}`,
      computed: `A log message built from values hides them from a query. ${HOW}`,
      missing: `A log with no message has no event to find it by. ${HOW}`,
      unnamed: `\`{{name}}\` passed as a function logs its input as the message. ${HOW}`,
    },
  },
  create(context) {
    const logOf = (node: ESTree.Node) => {
      const found = effectMember(context, node);

      return found?.module === 'Effect' &&
        (LOGS.has(found.member) || found.member === 'logWithLevel')
        ? found.member
        : undefined;
    };

    return {
      CallExpression(node) {
        const member = logOf(node.callee);

        if (member === undefined) return;

        // logWithLevel takes its level first.
        const message =
          node.arguments[member === 'logWithLevel' ? 1 : 0] ?? null;

        if (message === null) {
          context.report({ node, messageId: 'missing' });

          return;
        }

        if (message.type === 'Literal' && typeof message.value === 'string') {
          if (!EVENT.test(message.value)) {
            context.report({
              node: message,
              messageId: 'sentence',
              data: { text: message.value },
            });
          }

          return;
        }

        context.report({ node: message, messageId: 'computed' });
      },
      // `Effect.tapError(Effect.logError)`.
      MemberExpression(node) {
        const member = logOf(node);

        if (member === undefined || member === 'logWithLevel') return;

        const { parent } = node;

        if (parent.type === 'CallExpression' && parent.callee === node) return;

        context.report({
          node,
          messageId: 'unnamed',
          data: { name: context.sourceCode.getText(node) },
        });
      },
    };
  },
});

export default definePlugin({
  meta: { name: 'effect-logs' },
  rules: { 'log-event-name': rule },
});
