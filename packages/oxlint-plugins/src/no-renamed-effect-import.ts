// Reports a named import from Effect under another name
// (`import { Array as Arr } from 'effect'`). Effect's docs import its modules
// by their own names, so `Array` means Effect's module in every file that
// imports it, and `globalThis.Array` is the native one. The compiler reports a
// native call left on the shadowed name (`String(n)`, `Array.from`), because
// the module has no call signature and no such member. Namespace imports
// (`import * as Arr from 'effect/Array'`) are not checked: packages that
// import Effect a module at a time keep their own aliases.
import { definePlugin, defineRule } from '@oxlint/plugins';

const EFFECT = /^effect(?:\/|$)/u;

const rule = defineRule({
  meta: {
    type: 'suggestion',
    docs: {
      description:
        "Import Effect's exports under their own names: `import { Array } from 'effect'`, not `Array as Arr`.",
    },
    messages: {
      renamed:
        "Import `{{imported}}` from '{{source}}' as `{{imported}}`, not `{{local}}`. Where the file needs the native global of that name, write `globalThis.{{imported}}`.",
    },
  },
  create(context) {
    return {
      ImportSpecifier(node) {
        const declaration = node.parent;

        if (declaration.type !== 'ImportDeclaration') return;
        const source = declaration.source.value;

        if (!EFFECT.test(source)) return;

        const imported =
          node.imported.type === 'Identifier'
            ? node.imported.name
            : node.imported.value;

        if (imported === node.local.name) return;
        context.report({
          node,
          messageId: 'renamed',
          data: { imported, local: node.local.name, source },
        });
      },
    };
  },
});

export default definePlugin({
  meta: { name: 'effect-imports' },
  rules: { 'no-renamed-effect-import': rule },
});
