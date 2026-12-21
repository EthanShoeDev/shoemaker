// Requires a `Schema.TaggedError` class's tag to be its deterministic key, the
// one @effect/tsgo's effecttsgo/deterministic-keys gives services:
// `<package>/<path in the package, without a leading src/>/<ClassName>`. Two
// packages that each define `NotFound` then never share a `_tag`, so
// `catchTag` and decoding always know which one they hold.
//
// Provenance: effecttsgo/deterministic-keys checks Context.Service and
// Data.TaggedError keys but not Schema.TaggedError (probed on @effect/tsgo
// 0.78.0). Delete this rule if tsgo starts checking Schema.TaggedError.
import path from 'node:path';

import { definePlugin, defineRule } from '@oxlint/plugins';
import type { Context, ESTree } from '@oxlint/plugins';

import { effectMember } from './internal/effect-calls.ts';
import { findPackageRoot, readPackageName } from './internal/package-root.ts';

/**
 * The key tsgo's default pattern gives a class: the file's path in its
 * package, with a leading `src/`, the extension and a trailing `/index`
 * dropped, then the class name, unless it repeats the file's name.
 */
export const deterministicKey = (filename: string, className: string) => {
  const root = findPackageRoot(path.dirname(filename));

  if (root === null) return undefined;
  const name = readPackageName(root);

  if (name === null) return undefined;

  const relative = path
    .relative(root, filename)
    .split(path.sep)
    .join('/')
    .replace(/^src\//u, '')
    .replace(/\.[^./]+$/u, '');

  const base = relative.split('/').at(-1) ?? relative;
  const folder = relative.replace(/(?:^|\/)index$/u, '');

  const parts = [
    name,
    ...(folder === '' ? [] : [folder]),
    ...(base.toLowerCase() === className.toLowerCase() ? [] : [className]),
  ];

  return parts.join('/');
};

/** The tag literal of `class X extends Schema.TaggedError<X>()('tag', …)`. */
const tagOf = (context: Context, superClass: ESTree.Node | null) => {
  if (
    superClass?.type !== 'CallExpression' ||
    superClass.callee.type !== 'CallExpression'
  ) {
    return undefined;
  }

  const member = effectMember(context, superClass.callee.callee);

  if (member?.module !== 'Schema' || member.member !== 'TaggedError') {
    return undefined;
  }

  const [tag] = superClass.arguments;

  return tag?.type === 'Literal' && typeof tag.value === 'string'
    ? { node: tag, value: tag.value }
    : undefined;
};

const rule = defineRule({
  meta: {
    type: 'problem',
    fixable: 'code',
    docs: {
      description:
        "Require a Schema.TaggedError's tag to be its deterministic key.",
    },
    messages: {
      tag: 'This error\'s tag should be its deterministic key, "{{expected}}", as services\' keys are: two packages that both define "{{actual}}" would share a `_tag` that `catchTag` cannot tell apart. Update `catchTag`/`_tag` uses of the old tag too.',
    },
  },
  create(context) {
    const check = (node: ESTree.Class) => {
      if (node.id === null) return;
      const tag = tagOf(context, node.superClass);

      if (tag === undefined) return;

      const expected = deterministicKey(context.physicalFilename, node.id.name);

      if (expected === undefined || tag.value === expected) return;
      const quote = context.sourceCode.getText(tag.node).at(0) ?? "'";

      context.report({
        node: tag.node,
        messageId: 'tag',
        data: { expected, actual: tag.value },
        fix: (fixer) =>
          fixer.replaceText(tag.node, `${quote}${expected}${quote}`),
      });
    };

    return { ClassDeclaration: check, ClassExpression: check };
  },
});

export default definePlugin({
  meta: { name: 'error-tags' },
  rules: { 'deterministic-error-tag': rule },
});
