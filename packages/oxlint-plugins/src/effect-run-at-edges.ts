// Allows running an Effect only at an entry point: a program's `main`, a
// Worker's `fetch`, a framework adapter. Everywhere else the Effect goes back
// to its caller, so services, interruption and tracing reach every step.
//
// Provenance: the idea and the name come from the `kit-effect` oxlint plugin
// that Kit Langton's Effect skill describes
// (https://skills.kitlangton.com/skills/effect/LINT.md). That plugin is not
// published, so this is written from its description, without its `edges`
// option: shoemaker-oxlint-config turns the rule off for files named the way
// entry points are (`entryFiles`), so no repo keeps a list of its own.
// If Kit publishes kit-effect, delete this rule and vendor his instead.
import { definePlugin, defineRule } from '@oxlint/plugins';
import type { Context, ESTree } from '@oxlint/plugins';

import { effectMember } from './internal/effect-calls.ts';

// Every run function of Effect v4 (runPromise, runSyncExit, runForkWith, …).
const RUN = /^run[A-Z]/u;

// What a ManagedRuntime, or any runtime, runs an Effect with.
const RUNTIME_METHOD =
  /^run(?:Promise|PromiseExit|Sync|SyncExit|Fork|Callback)$/u;

/** Whether a node names a run of Effect or a platform runtime's runMain. */
const isRun = (context: Context, node: ESTree.Node) => {
  const member = effectMember(context, node);

  if (member === undefined) {
    // `runtime.runPromise(…)` on a ManagedRuntime, wherever it was made.
    return (
      node.type === 'MemberExpression' &&
      !node.computed &&
      node.property.type === 'Identifier' &&
      RUNTIME_METHOD.test(node.property.name)
    );
  }

  const { module, member: name } = member;

  if (module === 'Effect') return RUN.test(name);

  // NodeRuntime, BunRuntime and DenoRuntime from @effect/platform-*.
  return module.endsWith('Runtime') && name === 'runMain';
};

const rule = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        "Allow running an Effect (Effect.run*, a runtime's run methods, runMain) only at an entry point.",
    },
    messages: {
      run: '`{{run}}` runs an Effect outside an entry point. Return the Effect to its caller, so services, interruption and tracing reach it. Only an entry point runs one: a file named as one (`bin.ts`, `src/main.ts`, `src/worker.ts`, `entry.ts`, `entry.*.ts`, `*.runtime.ts`, `*.run.ts`, or under `scripts/` or `bench/`).',
    },
  },
  create(context) {
    const visit = (node: ESTree.Node) => {
      if (!isRun(context, node)) return;

      context.report({
        node,
        messageId: 'run',
        data: { run: context.sourceCode.getText(node) },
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

export default definePlugin({
  meta: { name: 'effect-edges' },
  rules: { 'effect-run-at-edges': rule },
});
