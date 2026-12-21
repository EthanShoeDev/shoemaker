// Whether code means the same where it would be written instead of its name.
// Each check answers no when it cannot tell: a helper left alone costs little,
// and one inlined on bad advice is a bug.
import type { Context, ESTree, Variable } from '@oxlint/plugins';

import {
  effectApplied,
  effectCall,
  effectMember,
  type FunctionNode,
  isFunction,
  resolve,
} from './effect-calls.ts';

export const LOOPS = new Set([
  'DoWhileStatement',
  'ForInStatement',
  'ForOfStatement',
  'ForStatement',
  'WhileStatement',
]);

const isNode = (value: unknown): value is ESTree.Node =>
  typeof value === 'object' && value !== null && 'type' in value;

export const someNode = (
  context: Context,
  root: ESTree.Node,
  test: (node: ESTree.Node) => boolean,
  enter: (node: ESTree.Node) => boolean = () => true,
): boolean => {
  if (test(root)) return true;

  for (const key of context.sourceCode.visitorKeys[root.type] ?? []) {
    // oxlint-disable-next-line anti-slop/no-reflect-get -- visitorKeys names the properties that hold a node's children, and no type ties the two together
    const held: unknown = Reflect.get(root, key);

    for (const child of Array.isArray(held) ? held : [held]) {
      if (
        isNode(child) &&
        enter(child) &&
        someNode(context, child, test, enter)
      ) {
        return true;
      }
    }
  }

  return false;
};

const isWithin = (node: ESTree.Node, outer: ESTree.Node) =>
  node.range[0] >= outer.range[0] && node.range[1] <= outer.range[1];

export const isReassigned = ({ references }: Variable) =>
  references.some((ref) => ref.isWrite() && !(ref.init ?? false));

/** Whether the node is in a function or a loop that `outer` holds. */
export const runsApart = (node: ESTree.Node, outer: ESTree.Node | null) => {
  let current = node.parent;

  while (current !== null && current !== outer) {
    if (isFunction(current) || LOOPS.has(current.type)) return true;
    current = current.parent;
  }

  return false;
};

/** An identifier that reads a variable, not the `b` of `a.b` or `{ b: c }`. */
const isName = (
  node: ESTree.Node,
): node is ESTree.Node & { readonly name: string } => {
  if (node.type === 'JSXIdentifier') return true;

  if (node.type !== 'Identifier') return false;
  const { parent } = node;

  if (parent?.type === 'MemberExpression') {
    return parent.object === node || parent.computed;
  }

  return !(
    parent?.type === 'Property' &&
    parent.key === node &&
    !parent.computed &&
    !parent.shorthand
  );
};

/** Whether every name the code takes from around it is the same at `place`. */
export const namesHold = (
  context: Context,
  code: ESTree.Node,
  place: ESTree.Node,
) =>
  !someNode(context, code, (node) => {
    if (!isName(node)) return false;
    const variable = resolve(context, node, node.name);

    // One of its own.
    if (variable !== undefined && isWithin(variable.scope.block, code)) {
      return false;
    }

    return resolve(context, place, node.name) !== variable;
  });

/** Whether a variable inside the function would take a name of the argument. */
const isCaptured = (
  context: Context,
  argument: ESTree.Node,
  read: ESTree.Node,
  fn: FunctionNode,
) =>
  someNode(context, argument, (node) => {
    if (!isName(node)) return false;
    const there = resolve(context, read, node.name);

    return (
      there !== undefined &&
      isWithin(there.scope.block, fn) &&
      // The parameters are gone once it is inlined.
      there.defs.every(
        ({ node: owner, type }) => type !== 'Parameter' || owner !== fn,
      )
    );
  });

/** `Live.layer` of an import or a class: set once, as it loads. */
const isStatic = (context: Context, node: ESTree.Node): boolean => {
  if (node.type === 'MemberExpression') {
    return !node.computed && isStatic(context, node.object);
  }

  if (node.type !== 'Identifier') return false;
  const type = resolve(context, node, node.name)?.defs[0]?.type;

  return type === 'ImportBinding' || type === 'ClassName';
};

/** Whether the node reads something that may be another value later. */
export const mayChange = (context: Context, node: ESTree.Node) => {
  if (node.type === 'ThisExpression') return true;

  if (node.type === 'MemberExpression') {
    return (
      !isStatic(context, node) &&
      // A method is looked up, not read: nobody swaps `fs.readFile`.
      !(node.parent.type === 'CallExpression' && node.parent.callee === node)
    );
  }

  if (!isName(node)) return false;
  const variable = resolve(context, node, node.name);

  return variable !== undefined && isReassigned(variable);
};

/**
 * Whether the node is a schema: `Schema.String`, `Schema.Struct({})`, what a
 * method of one returns, or a const that holds one.
 */
const isSchema = (context: Context, node: ESTree.Node): boolean => {
  if (node.type === 'Identifier') {
    const definition = resolve(context, node, node.name)?.defs[0]?.node;

    return (
      definition?.type === 'VariableDeclarator' &&
      definition.init !== null &&
      // Declared before it, so this ends.
      definition.range[1] <= node.range[0] &&
      isSchema(context, definition.init)
    );
  }

  const made = effectApplied(context, node) ?? effectMember(context, node);

  if (made !== undefined) return made.module === 'Schema';

  if (node.type === 'CallExpression') return isSchema(context, node.callee);

  return node.type === 'MemberExpression' && isSchema(context, node.object);
};

/** Effect's functions compute or describe, but these run, throw or change. */
const isActing = ({
  member,
  module,
}: {
  readonly member: string;
  readonly module: string;
}) => /^run|OrThrow|unsafe/iu.test(member) || module.startsWith('Mutable');

/** Whether a value put through the step of a pipeline may do something. */
const stepActs = (context: Context, step: ESTree.Node) => {
  const made = effectCall(context, step);

  // `Schema.decodeSync(P)` throws once it has the value.
  if (made !== undefined) return isActing(made) || made.member.endsWith('Sync');
  const member = effectMember(context, step);

  return member === undefined || isActing(member);
};

/** Whether the node does something, or may: what it is next to must wait. */
export const acts = (context: Context, node: ESTree.Node) => {
  if (node.type === 'CallExpression') {
    const { callee } = node;
    const called = effectCall(context, node);

    if (called !== undefined) {
      return (
        isActing(called) ||
        (called.member === 'pipe' &&
          node.arguments.slice(1).some((step) => stepActs(context, step)))
      );
    }

    // `Schema.decodeUnknownEffect(P)(value)`.
    if (effectCall(context, callee) !== undefined) {
      return stepActs(context, callee);
    }

    if (
      callee.type !== 'MemberExpression' ||
      callee.property.type !== 'Identifier'
    ) {
      return true;
    }

    const { name } = callee.property;

    return name === 'pipe'
      ? node.arguments.some((step) => stepActs(context, step))
      : // `User.make(value)` checks the value, and throws.
        name.startsWith('make') || !isSchema(context, callee.object);
  }

  return (
    node.type === 'AssignmentExpression' ||
    node.type === 'AwaitExpression' ||
    node.type === 'ImportExpression' ||
    node.type === 'NewExpression' ||
    node.type === 'TaggedTemplateExpression' ||
    node.type === 'ThrowStatement' ||
    node.type === 'UpdateExpression' ||
    node.type === 'YieldExpression' ||
    (node.type === 'UnaryExpression' && node.operator === 'delete')
  );
};

const outsideFunctions = (node: ESTree.Node) => !isFunction(node);

/** Whether evaluating the value does nothing and always gives the same. */
export const isSettled = (context: Context, value: ESTree.Node) =>
  isFunction(value) ||
  !someNode(
    context,
    value,
    (node) => acts(context, node) || mayChange(context, node),
    outsideFunctions,
  );

/** Whether the node may be skipped when the function runs. */
const isConditional = (start: ESTree.Node, fn: FunctionNode) => {
  let node = start;

  while (node.parent !== null && node !== fn) {
    const { parent } = node;

    if (
      (parent.type === 'ConditionalExpression' && parent.test !== node) ||
      (parent.type === 'IfStatement' && parent.test !== node) ||
      (parent.type === 'LogicalExpression' && parent.left !== node) ||
      (parent.type === 'AssignmentPattern' && parent.right === node) ||
      parent.type === 'ChainExpression' ||
      parent.type === 'SwitchCase' ||
      parent.type === 'TryStatement'
    ) {
      return true;
    }

    node = parent;
  }

  return false;
};

interface Given {
  readonly argument: ESTree.Node;
  readonly reads: ReadonlyArray<ESTree.Node>;
  readonly acts: boolean;
}

/** `a`, `a.b` or `1`, which can be written twice. */
const isPlain = (node: ESTree.Node): boolean => {
  if (node.type === 'MemberExpression') {
    return isPlain(node.object) && (!node.computed || isPlain(node.property));
  }

  return (
    node.type === 'Identifier' ||
    node.type === 'Literal' ||
    node.type === 'ThisExpression'
  );
};

/** Whether the body, with the argument where it is read, gives the same. */
const argumentFits = (
  context: Context,
  fn: FunctionNode,
  param: ESTree.ParamPattern,
  { argument, reads, acts: argumentActs }: Given,
  { isDeferred }: { readonly isDeferred: boolean },
) => {
  const isApart = isDeferred || reads.some((read) => runsApart(read, fn));
  const { body } = fn;

  const follows = (test: (node: ESTree.Node) => boolean) =>
    body !== null &&
    reads.some((read) =>
      someNode(
        context,
        body,
        (node) => node.range[1] <= read.range[0] && test(node),
      ),
    );

  const followsAct = () => follows((node) => acts(context, node));
  const isWritable = isPlain(argument);

  if (param.type !== 'Identifier') {
    // `({ a, b })` given `o` reads `o.a` where it read `a`; given
    // `{ a: 1, b: c }` it reads each straight from the literal.
    const isLiteral =
      argument.type === 'ObjectExpression' &&
      param.type === 'ObjectPattern' &&
      argument.properties.every(
        (property) => property.type === 'Property' && isPlain(property.value),
      );

    if (isLiteral && isSettled(context, argument)) return true;

    return (
      (isWritable || isLiteral) && !argumentActs && !isApart && !followsAct()
    );
  }

  if (isWritable && isSettled(context, argument)) return true;

  // Written twice, it would be evaluated twice and need a name again.
  if (!isWritable && reads.length > 1) return false;

  if (isFunction(argument)) return true;

  if (isApart) return false;

  if (argumentActs) {
    return (
      reads.length === 1 &&
      !reads.some((read) => isConditional(read, fn)) &&
      !follows((node) => acts(context, node) || mayChange(context, node))
    );
  }

  return isSettled(context, argument) || !followsAct();
};

/**
 * Whether the function's parameters can be replaced by the arguments of the
 * call: each is read as it was when the call was made, as often, and in the
 * same order. `isDeferred` when the body will run later than the call.
 */
export const argumentsFit = (
  context: Context,
  fn: FunctionNode,
  call: ESTree.CallExpression,
  { isDeferred }: { readonly isDeferred: boolean },
) => {
  const parameters = context.sourceCode
    .getDeclaredVariables(fn)
    .filter(({ defs }) => defs.some(({ type }) => type === 'Parameter'));

  const given = call.arguments.map((argument, index): Given => {
    const param = fn.params[index];

    return {
      argument,
      acts:
        !isFunction(argument) &&
        someNode(
          context,
          argument,
          (node) => acts(context, node),
          outsideFunctions,
        ),
      reads: parameters.flatMap(({ identifiers, references }) =>
        param !== undefined &&
        identifiers.some((identifier) => isWithin(identifier, param))
          ? references.map(({ identifier }) => identifier)
          : [],
      ),
    };
  });

  // Where one acts, all are still evaluated in the order they were given.
  const moving = given
    .filter((each) => each.acts || !isSettled(context, each.argument))
    .flatMap(({ reads }) => reads.map(({ range }) => range[0]));

  return (
    // A parameter the body assigns to is a variable of its own.
    !parameters.some(isReassigned) &&
    call.arguments.every(({ type }) => type !== 'SpreadElement') &&
    // A default and a rest are work the call would have to spell out.
    !fn.params.some((param) =>
      someNode(
        context,
        param,
        ({ type }) => type === 'AssignmentPattern' || type === 'RestElement',
      ),
    ) &&
    (!given.some((each) => each.acts) ||
      moving.every(
        (start, index) => index === 0 || start > (moving[index - 1] ?? 0),
      )) &&
    given.every((each, index) => {
      const param = fn.params[index];

      return param === undefined
        ? !each.acts
        : argumentFits(context, fn, param, each, { isDeferred }) &&
            !each.reads.some((read) =>
              isCaptured(context, each.argument, read, fn),
            );
    })
  );
};

/**
 * Whether the variables of the body, written among the statements around the
 * call, would take the name of one those statements read.
 */
export const hidesNames = (
  context: Context,
  fn: FunctionNode,
  call: ESTree.CallExpression,
) => {
  const scope = context.sourceCode.getScope(call);

  return (context.sourceCode.scopeManager.acquire(fn)?.variables ?? []).some(
    ({ defs, name }) => {
      const isLocal =
        defs.length > 0 &&
        defs.every(
          ({ type }) => type !== 'Parameter' && type !== 'FunctionName',
        );

      const outer = isLocal ? resolve(context, call, name) : undefined;

      return (
        outer !== undefined &&
        // Declared right there, the clash is a compile error and not a bug.
        outer.scope !== scope &&
        outer.references.some(({ identifier }) =>
          isWithin(identifier, scope.block),
        )
      );
    },
  );
};
