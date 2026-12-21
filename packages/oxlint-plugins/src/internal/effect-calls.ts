import type { Context, ESTree, Scope, Variable } from '@oxlint/plugins';

export type FunctionNode = ESTree.ArrowFunctionExpression | ESTree.Function;

export const isFunction = (node: ESTree.Node): node is FunctionNode =>
  node.type === 'ArrowFunctionExpression' ||
  node.type === 'FunctionExpression' ||
  node.type === 'FunctionDeclaration';

export const resolve = (
  { sourceCode }: Context,
  node: ESTree.Node,
  name: string,
): Variable | undefined => {
  let scope: Scope | null = sourceCode.getScope(node);

  while (scope !== null) {
    const found = scope.set.get(name);

    if (found !== undefined) return found;
    scope = scope.upper;
  }

  return undefined;
};

/** Where in effect a name is imported from. */
export const importOf = (
  context: Context,
  identifier: ESTree.Node & { readonly name: string },
) => {
  const [definition] =
    resolve(context, identifier, identifier.name)?.defs ?? [];

  if (
    definition?.type !== 'ImportBinding' ||
    definition.parent?.type !== 'ImportDeclaration'
  ) {
    return undefined;
  }

  const source = definition.parent.source.value;

  // Not @effect/vitest: an assertion is no Effect expression.
  if (!/^(?:@effect\/(?!vitest)|effect(?:\/|$))/u.test(source)) {
    return undefined;
  }

  const specifier = definition.node;

  return {
    source,
    file: source.split('/').at(-1) ?? source,
    imported:
      specifier.type === 'ImportSpecifier' &&
      specifier.imported.type === 'Identifier'
        ? specifier.imported.name
        : undefined,
  };
};

/**
 * `{ module: 'Effect', member: 'map' }` for `E.map` with `E` from effect, and
 * for a `map` imported from `effect/Effect`.
 */
export const effectMember = (context: Context, node: ESTree.Node) => {
  const member =
    node.type === 'MemberExpression' &&
    !node.computed &&
    node.property.type === 'Identifier'
      ? node.property.name
      : undefined;

  const root =
    node.type === 'MemberExpression' && member !== undefined
      ? node.object
      : node;

  if (root.type !== 'Identifier') return undefined;
  const found = importOf(context, root);

  if (found === undefined) return undefined;
  const { file, imported, source } = found;

  if (member !== undefined) return { module: imported ?? file, member };

  if (imported === undefined) return undefined;

  // The root exports modules, and from Function these two.
  if (source !== 'effect') return { module: file, member: imported };

  return imported === 'flow' || imported === 'pipe'
    ? { module: 'Function', member: imported }
    : undefined;
};

/** The Effect function called, in `Effect.map(x, f)`. */
export const effectCall = (context: Context, node: ESTree.Node) =>
  node.type === 'CallExpression'
    ? effectMember(context, node.callee)
    : undefined;

/** The same, and in `Effect.map(f)(x)`, which is a value and not an operator. */
export const effectApplied = (context: Context, node: ESTree.Node) =>
  node.type === 'CallExpression'
    ? (effectCall(context, node) ?? effectCall(context, node.callee))
    : undefined;
