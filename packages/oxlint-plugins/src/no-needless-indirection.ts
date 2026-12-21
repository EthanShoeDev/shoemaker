// Flags a name that only stands in for code used in one place. Each one is a
// jump for the reader, and Effect's rules match whole expressions: they cannot
// see through a held decoder, a held operator or a helper between two Effect
// calls, so prefer-typed-schema-decoder, missed-pipeable-opportunity,
// catch-die-to-or-die and others go quiet.
//
// Clippy's single_call_fn reports every function called once and says to
// expect many allows. This one reports only what reads at least as well
// inline: see `keepsItsName` for what earns a name.
import { definePlugin, defineRule } from '@oxlint/plugins';
import type { Context, ESTree, Variable } from '@oxlint/plugins';

import {
  effectApplied,
  effectCall,
  effectMember,
  type FunctionNode,
  importOf,
  isFunction,
  resolve,
} from './internal/effect-calls.ts';
import {
  acts,
  argumentsFit,
  hidesNames,
  isReassigned,
  isSettled,
  LOOPS,
  mayChange,
  namesHold,
  runsApart,
  someNode,
} from './internal/inlining.ts';

// A helper's weight is its AST nodes (types aside, so formatting and
// annotations do not count) plus this much for each branch. `&&`, `||` and `??`
// chain on one line, so they add less than control flow.
const BRANCH_WEIGHT = 8;
const LOGICAL_WEIGHT = 2;

// About four plain lines.
const MAX_WEIGHT = 36;

// Higher where the helper splits an expression Effect's rules read whole.
const MAX_WEIGHT_BETWEEN_EFFECTS = 60;

// Not `is`: a type guard decodes nothing, and its name reads as a condition.
const CODEC =
  /^(?:decode|encode)(?:Unknown)?(?:Effect|Exit|Option|Promise|Result|Sync)$/u;

// Calls that return something holding state (Atom.family, Effect.cachedFunction,
// Function.memoize, every Metric): calling again at each use is a different
// program.
const STATEFUL = /^(?:cached|family|make|memoize|once)/u;
const STATEFUL_MODULE = 'Metric';
const HOOK = /^use[A-Z]/u;

// A component's name is what React's tools and stack traces show.
const COMPONENT = /^[A-Z]\w*[a-z]/u;
const REACT_WRAPPER = /^(?:forwardRef|memo)$/u;

const BRANCHES = new Set([
  ...LOOPS,
  'ConditionalExpression',
  'IfStatement',
  'SwitchCase',
  'TryStatement',
]);

const BITWISE = new Set(['&', '|', '^', '<<', '>>', '>>>']);

const isCallee = (node: ESTree.Node) =>
  node.parent?.type === 'CallExpression' && node.parent.callee === node;

/** `f` of `f(x)` and of `a.f(x)`. */
const calledName = ({ callee }: ESTree.CallExpression) => {
  if (callee.type === 'Identifier') return callee.name;

  return callee.type === 'MemberExpression' &&
    callee.property.type === 'Identifier'
    ? callee.property.name
    : '';
};

const isPipe = (node: ESTree.Node) =>
  node.type === 'CallExpression' && calledName(node) === 'pipe';

/** Whether the node is a step of a pipeline, so surely a function. */
const isStep = (context: Context, node: ESTree.Node) => {
  const { parent } = node;

  if (parent?.type !== 'CallExpression') return false;
  // SAFETY: indexOf compares identity only; a node that is not one of the
  // call's arguments is not found and gives -1.
  const index = parent.arguments.indexOf(node as ESTree.Argument);

  // `pipe(value, step)` and `Function.pipe(value, step)` start with the value;
  // `value.pipe(step)` and `flow(step)` do not.
  const startsWithValue =
    parent.callee.type === 'Identifier' ||
    effectCall(context, parent)?.module === 'Function';

  return isPipe(parent)
    ? index >= (startsWithValue ? 1 : 0)
    : calledName(parent) === 'flow' && index !== -1;
};

const rule = defineRule({
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Disallow names that only stand in for code used in one place, above all where they hide it from the Effect rules.',
    },
    messages: {
      codec:
        'Apply the codec where the value is, `{{text}}({{schema}})(value)`, and keep only the schema at module level. Through "{{name}}" the Effect rules cannot see what is decoded or where.',
      operator:
        '"{{name}}" only holds `{{text}}(…)` for one use. Write it there, where the Effect rules can read the whole of it.',
      alias: '"{{name}}" is a second name for `{{text}}`. Use `{{text}}`.',
      helper:
        '"{{name}}" is small and used once. Inline it, with any comment it has. If the name or the boundary earns its place, disable this line with the reason.',
      hidden:
        '"{{name}}" is used once, inside an Effect expression, and hides its part from rules like missed-pipeable-opportunity and catch-die-to-or-die. Inline it, with any comment it has. If the boundary earns its place, disable this line with the reason.',
    },
  },
  create(context) {
    const { sourceCode } = context;

    return {
      'Program:exit'() {
        for (const scope of sourceCode.scopeManager.scopes) {
          for (const variable of scope.variables) check(context, variable);
        }
      },
    };
  },
});

const isStateful = ({
  member,
  module,
}: {
  readonly member: string;
  readonly module: string;
}) => module === STATEFUL_MODULE || STATEFUL.test(member);

const weightOf = (context: Context, body: ESTree.Node) => {
  let weight = 0;
  someNode(
    context,
    body,
    (node) => {
      weight += 1;

      if (BRANCHES.has(node.type)) weight += BRANCH_WEIGHT;

      if (node.type === 'LogicalExpression') weight += LOGICAL_WEIGHT;

      return false;
    },
    // Types weigh nothing; what a cast or `satisfies` wraps does.
    (node) => !node.type.startsWith('TS') || node.type.endsWith('Expression'),
  );

  return weight;
};

/** Whether the expression can be written again, or elsewhere, at no cost. */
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

/**
 * Whether writing the value at its use would evaluate it at another time: it
 * makes something (a layer, a client) or reads what may change, and the use is
 * not in the next statement, or is in a function or a loop.
 */
const evaluatesElsewhere = (
  context: Context,
  statement: ESTree.Node,
  value: ESTree.Node,
  use: ESTree.Node,
) => {
  const makesSomething = someNode(
    context,
    value,
    (node) => {
      if (node === value) return false;

      if (node.type === 'CallExpression') {
        // Effect's operators only describe; what they are given may make.
        const call = effectCall(context, node);

        return (
          call === undefined ||
          isStateful(call) ||
          acts(context, node) ||
          (call.module !== 'Effect' && call.module !== 'Function')
        );
      }

      return (
        node.type === 'NewExpression' ||
        node.type === 'TaggedTemplateExpression' ||
        mayChange(context, node)
      );
    },
    // What a function makes is made when it runs, wherever it is written.
    (node) => !isFunction(node),
  );

  if (!makesSomething) return false;
  // What runs in between may be what it depends on.
  let user = use;

  while (user.parent !== null && user.parent !== statement.parent) {
    user = user.parent;
  }

  const { parent } = statement;

  return (
    runsApart(use, parent) ||
    (parent?.type !== 'BlockStatement' && parent?.type !== 'Program') ||
    parent.body.findIndex(({ range }) => range[0] === user.range[0]) !==
      parent.body.findIndex(({ range }) => range[0] === statement.range[0]) + 1
  );
};

/** What the function gives back, when that is its last or only expression. */
const resultOf = ({ body }: FunctionNode): ESTree.Node | null => {
  if (body?.type !== 'BlockStatement') return body;
  const last = body.body.at(-1);

  return last?.type === 'ReturnStatement' ? last.argument : null;
};

/** Whether statements can be written in place of the statement the call is. */
const takesStatements = (
  call: ESTree.CallExpression,
  { returns }: { readonly returns: boolean },
) => {
  const outer =
    call.parent.type === 'YieldExpression' ||
    call.parent.type === 'AwaitExpression'
      ? call.parent.parent
      : call.parent;

  // `() => f(x)` holds statements once it has braces.
  if (outer.type === 'ArrowFunctionExpression') return true;

  if (outer.type !== 'VariableDeclarator') {
    return (
      outer.type === 'ExpressionStatement' || outer.type === 'ReturnStatement'
    );
  }

  // Not the start of a `for`, nor one of several names declared together.
  const { parent: declaration } = outer;

  return (
    returns &&
    declaration.type === 'VariableDeclaration' &&
    declaration.declarations.length === 1 &&
    ['BlockStatement', 'Program', 'StaticBlock', 'SwitchCase'].includes(
      declaration.parent.type,
    )
  );
};

/** Whether the body, a block, can be written where the call is. */
const bodyFits = (
  context: Context,
  body: ESTree.BlockStatement | ESTree.FunctionBody,
  call: ESTree.CallExpression,
) => {
  const last = body.body.at(-1);
  const returns = last?.type === 'ReturnStatement' && last.argument !== null;

  const returnsEarly = someNode(
    context,
    body,
    (node) => node.type === 'ReturnStatement' && node !== last,
    (node) => !isFunction(node),
  );

  return (
    !returnsEarly &&
    // A lone `return x` is the expression `x`.
    ((returns && body.body.length === 1) || takesStatements(call, { returns }))
  );
};

/** Whether a call of the function can be replaced by its body as it stands. */
const fitsAt = (
  context: Context,
  fn: FunctionNode,
  call: ESTree.CallExpression,
) => {
  const { body } = fn;
  // Where it is not yielded, an `Effect.fnUntraced` becomes an `Effect.gen`,
  // which holds any body, and runs later than its arguments were evaluated.
  const isDeferred = fn.generator && call.parent.type !== 'YieldExpression';

  if (
    !isDeferred &&
    body?.type === 'BlockStatement' &&
    (!bodyFits(context, body, call) || hidesNames(context, fn, call))
  ) {
    return false;
  }

  // `this` and `arguments` are the function's own, or those of where an arrow
  // function was written.
  const isBound =
    body !== null &&
    someNode(
      context,
      body,
      (node) =>
        node.type === 'ThisExpression' ||
        (node.type === 'Identifier' &&
          node.name === 'arguments' &&
          // Not `call.arguments`.
          !(
            node.parent?.type === 'MemberExpression' &&
            node.parent.property === node
          )),
      (node) =>
        node.type !== 'FunctionExpression' &&
        node.type !== 'FunctionDeclaration',
    );

  return (
    !isBound &&
    // Without `await`, an async function also turns a throw into a rejection.
    (!fn.async || call.parent.type === 'AwaitExpression') &&
    argumentsFit(context, fn, call, { isDeferred })
  );
};

/** What the size of a helper cannot say: its name or its signature does work. */
const keepsItsName = (context: Context, name: string, fn: FunctionNode) => {
  if (fn.body === null) return true;

  // Hooks and components are React's own units, and a type parameter or a type
  // guard exists only in a signature.
  if (
    HOOK.test(name) ||
    COMPONENT.test(name) ||
    (fn.typeParameters !== null && fn.typeParameters !== undefined) ||
    fn.returnType?.typeAnnotation.type === 'TSTypePredicate'
  ) {
    return true;
  }

  // The name says what a regex or bit arithmetic does, and a multi-line
  // template would bury its caller.
  return someNode(
    context,
    fn.body,
    (node) =>
      (node.type === 'Literal' && 'regex' in node) ||
      (node.type === 'Identifier' && node.name === 'RegExp') ||
      (node.type === 'BinaryExpression' && BITWISE.has(node.operator)) ||
      (node.type === 'TemplateElement' && node.value.raw.includes('\n')),
  );
};

/** Whether the helper's result is read by the Effect call around its use. */
const splitsEffects = (
  context: Context,
  fn: FunctionNode,
  call: ESTree.CallExpression,
) => {
  const result = resultOf(fn);

  // An `Effect.fnUntraced` is a generator: yielded, it is one inside another.
  // What it returns is the Effect's value, and not an Effect.
  if (fn.generator) return call.parent.type === 'YieldExpression';

  if (result === null) return false;
  const inner = effectApplied(context, result);

  if (call.parent.type === 'YieldExpression') {
    return inner?.module === 'Effect' && inner.member === 'gen';
  }

  const pipedOn =
    call.parent.type === 'MemberExpression' && isPipe(call.parent.parent);

  return (
    (inner !== undefined || isPipe(result)) &&
    (pipedOn ||
      isPipe(call.parent) ||
      effectApplied(context, call.parent) !== undefined)
  );
};

const checkHelper = (
  context: Context,
  variable: Variable,
  fn: FunctionNode,
  use: ESTree.Node,
) => {
  const call = use.parent;

  if (
    call?.type !== 'CallExpression' ||
    // Recursion.
    (use.range[0] >= fn.range[0] && use.range[1] <= fn.range[1])
  ) {
    return undefined;
  }

  // A hook compares the function it is given by identity, and a component's
  // wrapper shows its name.
  const given = calledName(call);

  if (!isCallee(use) && (HOOK.test(given) || REACT_WRAPPER.test(given))) {
    return undefined;
  }

  if (
    !namesHold(context, fn, use) ||
    (isCallee(use) && !fitsAt(context, fn, call))
  ) {
    return undefined;
  }

  if (fn.body === null || keepsItsName(context, variable.name, fn)) {
    return undefined;
  }

  const weight = weightOf(context, fn.body);

  // Effect's rules read the functions given to its operators, like the one in
  // `Effect.catch((e) => Effect.die(e))`, but not a generator there.
  const hides = isCallee(use)
    ? splitsEffects(context, fn, call)
    : (!fn.generator && effectCall(context, call)?.module === 'Effect') ||
      // `.pipe` belongs to the value, so what the step makes tells.
      (isStep(context, use) &&
        effectApplied(context, resultOf(fn) ?? fn) !== undefined);

  if (hides && weight <= MAX_WEIGHT_BETWEEN_EFFECTS) {
    return 'hidden';
  }

  return weight <= MAX_WEIGHT ? 'helper' : undefined;
};

/** The variable's own `const` declarator or function declaration. */
const declarationOf = ({ defs }: Variable) => {
  const [definition] = defs;

  if (definition === undefined || defs.length > 1) return undefined;
  const { node } = definition;

  if (node.type === 'FunctionDeclaration') {
    return { id: node.id ?? node, value: node, statement: node };
  }

  return node.type === 'VariableDeclarator' &&
    node.id.type === 'Identifier' &&
    node.init !== null &&
    node.parent.type === 'VariableDeclaration' &&
    node.parent.kind === 'const'
    ? { id: node.id, value: node.init, statement: node.parent }
    : undefined;
};

/** The function a helper is: itself, or the one `Effect.fnUntraced` wraps. */
const functionOf = (context: Context, value: ESTree.Node) => {
  if (isFunction(value)) return value.generator ? undefined : value;

  if (value.type !== 'CallExpression') return undefined;
  const callee = effectMember(context, value.callee);
  const [first] = value.arguments;

  // `Effect.fn('name')(…)` is not here: the name is a span.
  return callee?.module === 'Effect' &&
    (callee.member === 'fnUntraced' || callee.member === 'fn') &&
    value.arguments.length === 1 &&
    first !== undefined &&
    isFunction(first)
    ? first
    : undefined;
};

/** `Effect.orDie` for the `orDie` of `const { orDie } = Effect`. */
const destructuredFrom = (context: Context, { defs, name }: Variable) => {
  const node = defs[0]?.node;

  if (
    node?.type !== 'VariableDeclarator' ||
    node.id.type !== 'ObjectPattern' ||
    node.init?.type !== 'Identifier' ||
    importOf(context, node.init) === undefined
  ) {
    return undefined;
  }

  for (const property of node.id.properties) {
    if (
      property.type === 'Property' &&
      property.key.type === 'Identifier' &&
      property.value.type === 'Identifier' &&
      property.value.name === name
    ) {
      return {
        id: property.value,
        value: node.init,
        text: `${node.init.name}.${property.key.name}`,
      };
    }
  }

  return undefined;
};

const aliasOf = (
  context: Context,
  { id, value }: { readonly id: ESTree.Node; readonly value: ESTree.Node },
  { isApplied }: { readonly isApplied: boolean },
) => {
  // An annotation widens the type, which is a use of its own.
  if (
    id.type === 'Identifier' &&
    id.typeAnnotation !== null &&
    id.typeAnnotation !== undefined
  ) {
    return undefined;
  }

  if (value.type === 'MemberExpression') {
    return effectMember(context, value) !== undefined && isApplied
      ? context.sourceCode.getText(value)
      : undefined;
  }

  if (value.type !== 'Identifier') return undefined;
  const source = resolve(context, value, value.name);
  const [definition] = source?.defs ?? [];

  if (source === undefined || definition === undefined) return undefined;

  // A copy of something that changes is a snapshot. An import can change
  // under a function that saved it; a module-level rename saves nothing.
  const changes =
    isReassigned(source) ||
    (definition.type === 'ImportBinding' &&
      context.sourceCode.getScope(id).type !== 'module');

  return changes ? undefined : value.name;
};

/**
 * The codec a name holds: `Schema.decodeEffect(P)`, or the same spelled
 * `(x) => Schema.decodeEffect(P)(x)`.
 */
const codecOf = (context: Context, value: ESTree.Node) => {
  let codec = value;

  if (isFunction(value)) {
    const [param, ...others] = value.params;
    const result = resultOf(value);

    const [argument] =
      result?.type === 'CallExpression' ? result.arguments : [];

    if (
      result?.type !== 'CallExpression' ||
      (value.body?.type === 'BlockStatement' && value.body.body.length > 1) ||
      param?.type !== 'Identifier' ||
      argument?.type !== 'Identifier' ||
      argument.name !== param.name ||
      others.length > 0 ||
      // Options given with the value.
      result.arguments.length > 1 ||
      (value.typeParameters !== null && value.typeParameters !== undefined)
    ) {
      return undefined;
    }

    codec = result.callee;
  }

  const call = effectCall(context, codec);

  return codec.type === 'CallExpression' &&
    call?.module === 'Schema' &&
    CODEC.test(call.member)
    ? codec
    : undefined;
};

const check = (context: Context, variable: Variable) => {
  const { name } = variable;

  const uses = variable.references
    .filter((ref) => ref.isRead())
    .map((ref): ESTree.Node => ref.identifier);

  // Called or piped through, so a function: `const Email = Schema.String`
  // names a value of the domain.
  const isApplied = uses.some((use) => isCallee(use) || isStep(context, use));
  const member = destructuredFrom(context, variable);

  const holds = (value: ESTree.Node) =>
    uses.every((use) => namesHold(context, value, use));

  if (member !== undefined && isApplied && holds(member.value)) {
    const { id, text } = member;
    context.report({ node: id, messageId: 'alias', data: { name, text } });

    return;
  }

  const declaration = declarationOf(variable);

  if (declaration === undefined) return;
  const { id, statement, value } = declaration;

  const isExported =
    (statement.parent.type !== 'Program' &&
      statement.parent.type.startsWith('Export')) ||
    uses.some((use) => (use.parent?.type ?? '').startsWith('Export'));

  const report = (messageId: string, text = '', schema = '') => {
    context.report({ node: id, messageId, data: { name, text, schema } });
  };

  const codec = codecOf(context, value);

  if (codec !== undefined) {
    if (!holds(codec) || !isSettled(context, codec)) return;
    const [schema, ...options] = codec.arguments;

    // Options repeated at every use could drift apart.
    if (options.length === 0 || (!isExported && uses.length === 1)) {
      report(
        'codec',
        context.sourceCode.getText(codec.callee),
        schema !== undefined && isPlain(schema)
          ? context.sourceCode.getText(schema)
          : 'MySchema',
      );
    }

    return;
  }

  const alias = aliasOf(context, declaration, { isApplied });

  if (alias !== undefined) {
    if (holds(value)) report('alias', alias);

    return;
  }

  const [use] = uses;

  if (isExported || use === undefined || uses.length > 1) return;
  const fn = functionOf(context, value);

  if (fn !== undefined) {
    const messageId = checkHelper(context, variable, fn, use);

    if (messageId !== undefined) report(messageId);

    return;
  }

  const call = effectCall(context, value);

  if (
    value.type === 'CallExpression' &&
    call !== undefined &&
    !isStateful(call) &&
    // `const runPromise = Effect.runPromiseWith(context)` is how code outside
    // Effect is given a way in, and hides nothing.
    !(call.module === 'Effect' && call.member.startsWith('run')) &&
    (isStep(context, use) ||
      // A call from another module may hold state where it is called
      // (HttpEffect.toWebHandler); Effect's own operators do not.
      (isCallee(use) &&
        (call.member === 'flow' || call.module === 'Effect'))) &&
    !someNode(
      context,
      value,
      ({ type }) => type === 'AwaitExpression' || type === 'YieldExpression',
    ) &&
    holds(value) &&
    !evaluatesElsewhere(context, statement, value, use) &&
    weightOf(context, value) <= MAX_WEIGHT_BETWEEN_EFFECTS
  ) {
    report('operator', context.sourceCode.getText(value.callee));
  }
};

export default definePlugin({
  meta: { name: 'indirection' },
  rules: { 'no-needless-indirection': rule },
});
