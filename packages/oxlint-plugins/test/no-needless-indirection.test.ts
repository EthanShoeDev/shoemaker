import plugin from '../src/no-needless-indirection.ts';
import { ruleOf, tester } from './rule-tester.ts';

const effect =
  "import { Arr, Atom, Effect, Layer, ManagedRuntime, Option, Schema } from 'effect';\n";

const react = "import * as React from 'react';\n";

const reported = (messageId: string) => [{ messageId }];

tester.run(
  'indirection/no-needless-indirection',
  ruleOf(plugin, 'no-needless-indirection'),
  {
    valid: [
      {
        name: 'a branch given a call that may throw',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(Option.getOrThrow(y))];`,
      },
      {
        name: 'a branch given a decode that may throw',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(Schema.decodeSync(P)(y))];`,
      },
      {
        name: 'a branch given a pipeline that may throw',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(y.pipe(Option.getOrThrow))];`,
      },
      {
        name: 'a branch given a pipeline that decodes',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(y.pipe(Schema.decodeSync(P)))];`,
      },
      {
        name: 'a branch given a pipeline that runs',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(y.pipe(Effect.runPromise))];`,
      },
      {
        name: 'a branch given a pipeline through an unknown function',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(y.pipe(save))];`,
      },
      {
        name: 'a branch given a runtime that runs',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(ManagedRuntime.make(live).runPromise(y))];`,
      },
      {
        name: 'a branch given a method that changes an array',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(Arr.make(1).push(2))];`,
      },
      {
        name: 'a branch given a schema that checks a value',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(Schema.String.make(y))];`,
      },
      {
        name: 'a default the call may need',
        code: 'const inc = (a = 1) => a + 1; export const x = [inc(maybe)];',
      },
      {
        name: 'a default inside a pattern',
        code: 'const inc = ({ a = 1 }) => a + 1; export const x = [inc(o)];',
      },
      {
        name: 'a rest inside a pattern',
        code: 'const split = ({ id, ...rest }) => [id, rest]; export const x = [split(o)];',
      },
      {
        name: 'a closure over a variable that changes',
        code: 'const later = (n) => () => log(n); export const x = () => { let n = 1; const f = later(n); n = 2; return f; };',
      },
      {
        name: 'a closure over a property',
        code: 'const later = (n) => () => log(n); export const x = () => { const f = later(state.count); state.count = 2; return [f]; };',
      },
      {
        name: 'a property read after a call that may set it',
        code: 'const go = (a) => [start(), a]; export const x = [go(state.count)];',
      },
      {
        name: 'a name that is another variable at the call',
        code: 'const factor = 10; const scale = (a) => a * factor; export const x = (factor) => [scale(3), factor];',
      },
      {
        name: 'an argument that a variable of the body would capture',
        code: 'const g = (a) => [1].map((n) => n + a); export const x = (n) => [g(n)];',
      },
      {
        name: 'a second name whose first is hidden at the use',
        code: 'const b = 1; const a = b; export const x = (b) => [a, b];',
      },
      {
        name: 'a codec whose schema is hidden at the use',
        code: `${effect}const P = Schema.String; const decode = Schema.decodeUnknownEffect(P); export const x = (P) => [decode(P)];`,
      },
      {
        name: 'an operator whose names are hidden at the use',
        code: `${effect}const f = 1; const op = Effect.map(() => f); export const x = (f) => y.pipe(op, g(f));`,
      },
      {
        name: 'an operator holding a value that changes',
        code: `${effect}export const x = () => { let n = 1; const op = Effect.as(n); n = 2; return y.pipe(op); };`,
      },
      {
        name: 'an operator holding what was awaited',
        code: `${effect}const op = Effect.provide(await ready); export const x = () => y.pipe(op);`,
      },
      {
        name: 'a call given to a branch',
        code: 'const lazy = (v) => (ready ? v : null); export const x = [lazy(compute())];',
      },
      {
        name: 'calls the body reads in another order',
        code: 'const sub = (a, b) => b - a; export const x = [sub(one(), two())];',
      },
      {
        name: 'a call the body never reads',
        code: 'const drop = (a) => 1; export const x = [drop(compute())];',
      },
      {
        name: 'a call read after another call',
        code: 'const go = (a) => [start(), a]; export const x = [go(compute())];',
      },
      {
        name: 'a computed lookup read more than once',
        code: 'const isFile = (t) => t === 1 || t === 2; export const x = [isFile(input[at + 4])];',
      },
      {
        name: 'a value at the head of Function.pipe',
        code: "import { Effect, Function as Fn } from 'effect'; const live = Effect.provide(a); export const x = Fn.pipe(live, build);",
      },
      {
        name: 'a codec applied in place',
        code: `${effect}const P = Schema.Struct({}); export const f = (id) => Effect.flatMap(get(id), (row) => Schema.decodeUnknownEffect(P)(row));`,
      },
      {
        name: 'a reused codec with options of its own',
        code: `${effect}const decode = Schema.decodeUnknownEffect(P, { errors: 'all' }); export const x = [decode(a), decode(b)];`,
      },
      {
        name: 'a codec of something that is not effect',
        code: "import { Schema } from './schema'; const decode = Schema.decodeUnknownEffect(P); export const x = decode(a);",
      },
      {
        name: 'a reused operator',
        code: `${effect}const provide = Effect.provide(live); export const x = [a.pipe(provide), b.pipe(provide)];`,
      },
      {
        name: 'an operator that needs the generator around it',
        code: `${effect}export const x = Effect.gen(function* () { const provide = Effect.provideContext(yield* Effect.context()); return (y) => y.pipe(provide); });`,
      },
      {
        name: 'a call that returns state',
        code: `${effect}const rowAtom = Atom.family((id) => make(id)); export const x = (id) => id.pipe(rowAtom);`,
      },
      {
        name: 'a value, not a step, at the head of a pipeline',
        code: `${effect}const live = Layer.succeed(Tag, 1); export const x = pipe(live, build);`,
      },
      {
        name: 'a function used twice',
        code: 'const f = (a) => a + 1; export const x = f(1) + f(2);',
      },
      {
        name: 'an exported function',
        code: 'export const f = (a) => a + 1; f(1);',
      },
      {
        name: 'a function exported by name',
        code: 'const f = (a) => a + 1; export { f };',
      },
      {
        name: 'a recursive function',
        code: 'const f = (n) => (n === 0 ? 0 : f(n - 1));',
      },
      {
        name: 'a function kept in an object',
        code: 'const create = () => go(); export const api = { create };',
      },
      {
        name: 'a named span',
        code: `${effect}const create = Effect.fn('Users.create')(function* () { yield* go; }); export const x = create();`,
      },
      {
        name: 'a type guard',
        code: 'const isA = (v: unknown): v is A => v === 1; export const x = isA(q) ? q : null;',
      },
      {
        name: 'a generic function',
        code: 'const of = <T,>(v: T) => [v, v]; export const x = of(1);',
      },
      {
        name: 'a named regex',
        code: 'const indentOf = (text) => /^\\s+/u.exec(text)?.[0]; export const x = indentOf(t);',
      },
      {
        name: 'a named regex built from a string',
        code: "const closes = (line, n) => new RegExp(source(n), 'u').test(line); export const x = [closes(l, 1)];",
      },
      {
        name: 'named bit arithmetic',
        code: 'const isExecutable = (mode) => (mode & 0o111) !== 0; export const x = isExecutable(m);',
      },
      {
        name: 'a multi-line template',
        code: 'const page = () => `<html>\n</html>`; export const x = [page()];',
      },
      {
        name: 'branches that would bury the caller',
        code: "const toText = (data) => Array.isArray(data) ? join(data) : isBuffer(data) ? read(data) : isText(data) ? data : data.toString('utf8'); export const x = parse(toText(d));",
      },
      {
        name: 'a big function whose body is cast',
        code: 'const f = (a) => ({ a: [a.b, a.c, a.d], e: go(a.f, a.g), h: { i: a.j, k: a.l, m: [a.n, a.o] }, p: a.q }) as Big; export const x = [f(b)];',
      },
      {
        name: 'an early return',
        code: 'const f = (a) => { if (a) return 1; return 2; }; export const x = f(1);',
      },
      {
        name: 'statements called from inside an expression',
        code: 'const f = (a) => { const b = go(a); return b.c; }; export const x = [f(1)];',
      },
      {
        name: 'an argument the body would repeat',
        code: 'const range = (a) => [a.start, a.end]; export const x = range(locate(node));',
      },
      {
        name: 'a custom hook',
        code: `${react}const usePlayer = () => React.useState(0); export const Page = () => usePlayer();`,
      },
      {
        name: 'a function a hook compares by identity',
        code: `${react}const subscribe = (cb) => listen(cb); export const useX = () => React.useSyncExternalStore(subscribe, get);`,
      },
      {
        name: 'an alias that widens',
        code: 'const a = { b: 1 }; const c: Record<string, number> = a; export const x = [c];',
      },
      {
        name: 'a snapshot of a variable',
        code: 'let t = 1; t = 2; const was = t; export const x = [was];',
      },
      {
        name: 'a snapshot of an import',
        code: "import { getLocale } from './i18n'; export const x = () => { const before = getLocale; return before; };",
      },
      {
        name: 'a property of an imported value',
        code: "import { presets } from './presets'; const minimal = presets.minimal; export const x = [minimal];",
      },
      {
        name: 'a second name for a value of the domain',
        code: `${effect}const Email = Schema.String; export const x = Schema.Struct({ Email });`,
      },
      {
        name: 'an operator that makes something, used in a function',
        code: `${effect}const provide = Effect.provide(makeLayer()); export const x = (y) => y.pipe(provide);`,
      },
      {
        name: 'an operator that makes something, used in a loop',
        code: `${effect}const provide = Effect.provide(makeLayer()); for (const y of ys) go(y.pipe(provide));`,
      },
      {
        name: "another module's function, which may hold state",
        code: `import { HttpEffect } from 'effect/http'; const handle = HttpEffect.toWebHandler(app); export const x = (request) => handle(request);`,
      },
      {
        name: 'a way to run effects from outside Effect',
        code: `${effect}const runPromise = Effect.runPromiseWith(context); export const x = (id) => runPromise(load(id));`,
      },
      {
        name: 'a named type guard from a schema',
        code: `${effect}const isFoo = Schema.is(Foo); export const x = isFoo(y) ? y : null;`,
      },
      {
        name: 'a destructured argument that would be evaluated twice',
        code: `const sum = ({ a, b }) => a + b; export const x = [sum(compute())];`,
      },
      {
        name: 'a default that the argument may need',
        code: `const next = (a = 1) => a + 1; export const x = [next(compute())];`,
      },
      {
        name: 'a property of a call, read twice',
        code: `const range = (a) => [a.start, a.end]; export const x = [range(locate(node).span)];`,
      },
      {
        name: "a generator whose value, not itself, is an Effect call's",
        code: `${effect}const names = Effect.fnUntraced(function* (id) { return Option.map(yield* load(id, { a: b, c: d, e: f, g: h, i: j, k: l, m: n, o: p, q: r }), (row) => row.name); }); export const x = Effect.map(names(1), (n) => n.length);`,
      },
      {
        name: 'a long callback outside Effect',
        code: `${effect}const toRow = (a) => ({ a: [a.b, a.c, a.d], e: go(a.f, a.g), h: { i: a.j, k: a.l, m: [a.n, a.o] }, p: a.q }); export const x = rows.map(toRow);`,
      },
      {
        name: 'an exported codec with options of its own',
        code: `${effect}export const decode = Schema.decodeUnknownEffect(P, { errors: 'all' });`,
      },
      {
        name: 'a function that decodes part of what it gets',
        code: `${effect}export const decode = (x) => Schema.decodeUnknownEffect(P)(x.body);`,
      },
      {
        name: 'a decoded value',
        code: `${effect}const user = Schema.decodeUnknownSync(P)(raw); export const x = [user, user];`,
      },
      {
        name: 'a flow that makes something, used in a function',
        code: `import { Effect, flow } from 'effect'; const step = flow(Effect.map(a), Effect.provide(makeLayer())); export const x = (y) => y.pipe(step);`,
      },
      {
        name: 'a flow that is not from effect',
        code: `import { flow } from './flow'; const step = flow(a, b); export const x = y.pipe(step);`,
      },
      {
        name: 'a rest parameter',
        code: `const count = (...xs) => xs.length; export const x = [count(a, b)];`,
      },
      {
        name: 'a spread argument',
        code: `const add = (a, b) => a + b; export const x = [add(...xs)];`,
      },
      {
        name: 'a parameter the body assigns to',
        code: `const clean = (t) => { t = t.trim(); return t; }; export const x = () => { const y = clean(raw); return [y]; };`,
      },
      {
        name: 'a function with its own this',
        code: `function size() { return this.length; } export const x = [size()];`,
      },
      {
        name: 'a function that reads arguments',
        code: `function size() { return arguments.length; } export const x = [size(1, 2)];`,
      },
      {
        name: 'nested ternaries',
        code: `const kind = (x) => x.a ? x.b.c : x.d ? x.e.f : x.g ? x.h.i : x.j; export const x = [kind(y)];`,
      },
      {
        name: 'an async function whose promise is kept',
        code: `const load = async (id) => (await get(id)).body; export const x = [load(1)];`,
      },
      {
        name: 'a metric',
        code: `import { Metric } from 'effect'; const requests = Metric.counter('requests'); export const x = y.pipe(requests);`,
      },
      {
        name: 'a long held operator',
        code: `${effect}const recover = Effect.catch((e) => { const a = read(e.one, e.two); const b = read(e.three, e.four); log(a.x, b.x, a.y, b.y); if (a.z) return Effect.fail(b.z); if (b.q) return Effect.fail(a.q); return Effect.die([a, b, e]); }); export const x = y.pipe(recover);`,
      },
      {
        name: 'throw in an expression',
        code: `const fail = (m) => { throw new Error(m); }; export const x = value ?? fail('missing');`,
      },
      {
        name: 'empty block in an expression',
        code: `const noop = () => {}; export const x = [noop()];`,
      },
      {
        name: 'loop in an expression',
        code: `const each = (xs) => { for (const y of xs) go(y); }; export const x = [each(ys)];`,
      },
      {
        name: 'no result for a declaration',
        code: `const log = (m) => { one(m); two(m); }; export const x = () => { const y = log(a); return [y]; };`,
      },
      {
        name: 'call argument read in an inner function',
        code: `const above = (min) => (x) => x >= min; export const x = items.filter(above(computeMin()));`,
      },
      {
        name: 'call argument read in a loop',
        code: `const fill = (n) => { for (const y of ys) y.set(n); }; export const x = () => { fill(compute()); };`,
      },
      {
        name: 'for initialiser',
        code: `const start = (a) => { const b = go(a); return b.c; }; export const x = () => { for (let i = start(1); i < 9; i++) go(i); };`,
      },
      {
        name: 'one of two declarators',
        code: `const start = (a) => { const b = go(a); return b.c; }; export const x = () => { const p = 1, q = start(2); return [p, q]; };`,
      },
      {
        name: 'typeof the helper',
        code: `const makeStore = () => ({ a: 1, b: 2 }); export type Store = ReturnType<typeof makeStore>; export const store = [makeStore()];`,
      },
      {
        name: 'React.memo',
        filename: 'a.tsx',
        code: `import * as React from 'react'; const Row = ({ a }) => <li>{a}</li>; export const Fast = React.memo(Row);`,
      },
      {
        name: 'forwardRef',
        filename: 'a.tsx',
        code: `import { forwardRef } from 'react'; const Field = (props, ref) => <input ref={ref} />; export const X = forwardRef(Field);`,
      },
      {
        name: 'overloads',
        code: `function parse(x: string): string; function parse(x: number): number; function parse(x: any) { return x; } export const x = [parse(1)];`,
      },
      {
        name: 'fnUntraced, not yielded, call argument',
        code: `${effect}const load = Effect.fnUntraced(function* (id) { return yield* get(id); }); export const x = load(compute());`,
      },
      {
        name: 'fnUntraced, yielded, early return',
        code: `${effect}const load = Effect.fnUntraced(function* (id) { if (id === 0) return null; return yield* get(id); }); export const x = Effect.gen(function* () { const y = yield* load(1); return [y]; });`,
      },
      {
        name: 'destructured value of an effect',
        code: `${effect}export const x = Effect.gen(function* () { const { get } = yield* Users; return yield* get(1); });`,
      },
      {
        name: 'destructured local object',
        code: `const { get } = client; export const x = [get(1), get(2)];`,
      },
      {
        name: 'an exported function that decodes with options',
        code: `${effect}export const decode = (x) => Schema.decodeUnknownEffect(P)(x, { errors: 'all' });`,
      },
      {
        name: 'a runner given to a pipe',
        code: `${effect}const run = Effect.runPromiseWith(context); export const x = (load) => load.pipe(Effect.scoped, run);`,
      },
      {
        name: 'a medium generator given to an Effect call',
        code: `${effect}const record = Effect.fnUntraced(function* (row) { const entry = yield* current; yield* write(entry, [row.a, row.b, row.c, row.d, row.e, row.f, row.g, row.h, row.i, row.j, row.k, row.l]); }); export const x = Effect.tap(save, record);`,
      },
      {
        name: 'a medium helper read by an assertion',
        code: "import { assert } from '@effect/vitest'; const names = (row) => all([row.a, row.b, row.c, row.d, row.e, row.f, row.g, row.h, row.i, row.j, row.k, row.l]); assert.deepStrictEqual(names(a), []);",
      },
    ],
    invalid: [
      {
        name: 'a branch given an Effect value',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(Option.some(y))];`,
        errors: reported('helper'),
      },
      {
        name: 'a branch given a pipeline of Effect steps',
        code: `${effect}const lazy = (v) => (ready ? v : null); export const x = [lazy(y.pipe(Option.map(f), Option.flatten))];`,
        errors: reported('helper'),
      },
      {
        name: 'a held sync codec',
        code: `${effect}const decode = Schema.decodeUnknownSync(P); export const x = (a) => [decode(a)];`,
        errors: reported('codec'),
      },
      {
        name: 'a codec of a schema refined in place',
        code: `${effect}const User = Schema.String; const decode = Schema.decodeUnknownEffect(User.check(isShort)); export const x = (a) => [decode(a)];`,
        errors: reported('codec'),
      },
      {
        name: 'a closure over a name that never changes',
        code: 'const later = (n) => () => log(n); export const x = (n) => [later(n)];',
        errors: reported('helper'),
      },
      {
        name: 'a call read once, first',
        code: 'const inc = (a) => a + 1; export const x = [inc(compute())];',
        errors: reported('helper'),
      },
      {
        name: 'calls read in the order they are given',
        code: 'const add = (a, b) => a + b; export const x = [add(one(), two())];',
        errors: reported('helper'),
      },
      {
        name: 'a step of Function.pipe',
        code: "import { Effect, Function as Fn } from 'effect'; const op = Effect.map(f); export const x = Fn.pipe(y, op);",
        errors: reported('operator'),
      },
      {
        name: 'a codec of a schema built with methods',
        code: `${effect}const decode = Schema.decodeUnknownOption(Schema.String.check(Schema.isMinLength(1))); export const x = (a) => [decode(a)];`,
        errors: reported('codec'),
      },
      {
        name: 'a medium expression given to an Effect call',
        code: `${effect}const toEntry = (row) => all([row.a, row.b, row.c, row.d, row.e, row.f, row.g, row.h, row.i, row.j, row.k, row.l]); export const x = Effect.forEach(rows, toEntry);`,
        errors: reported('hidden'),
      },
      {
        name: 'a small helper read by an assertion',
        code: "import { assert } from '@effect/vitest'; const names = (rows) => rows.length; assert.strictEqual(names(a), 1);",
        errors: reported('helper'),
      },
      {
        name: 'a medium step of a pipeline',
        code: `${effect}const step = (e) => Effect.map(e, (row) => [row.a, row.b, row.c, row.d, row.e, row.f, row.g, row.h, row.i, row.j, row.k, row.l]); export const x = y.pipe(step);`,
        errors: reported('hidden'),
      },
      {
        name: 'statements where an arrow function can take braces',
        code: 'const pick = (size) => { set({ ...all, size }); }; export const x = [(size) => pick(size)];',
        errors: reported('helper'),
      },
      {
        name: 'a function named like a constant',
        code: 'const SPARSE = (row) => row > 1; export const x = probe(SPARSE);',
        errors: reported('helper'),
      },
      {
        name: 'throw as a statement',
        code: `const fail = (m) => { throw new Error(m); }; export const x = () => { fail('missing'); };`,
        errors: reported('helper'),
      },
      {
        name: 'plain argument in an inner function',
        code: `const above = (min) => (x) => x >= min; export const x = items.filter(above(min));`,
        errors: reported('helper'),
      },
      {
        name: 'its own declaration',
        code: `const start = (a) => { const b = go(a); return b.c; }; export const x = () => { const q = start(2); return [q]; };`,
        errors: reported('helper'),
      },
      {
        name: 'fnUntraced, not yielded, early return',
        code: `${effect}const load = Effect.fnUntraced(function* (id) { if (id === 0) return null; return yield* get(id); }); export const x = load(1);`,
        errors: reported('helper'),
      },
      {
        name: 'fnUntraced, yielded, medium',
        code: `${effect}const load = Effect.fnUntraced(function* (id) { const row = yield* get(id, { a: b, c: d, e: f, g: h, i: j, k: l, m: n }); const user = yield* toUser(row.one, row.two, row.three); return user.email; }); export const x = Effect.gen(function* () { const y = yield* load(1); return [y]; });`,
        errors: reported('hidden'),
      },
      {
        name: 'destructured Effect function',
        code: `${effect}const { orDie } = Effect; export const x = [orDie(a), orDie(b)];`,
        errors: reported('alias'),
      },
      {
        name: 'destructured decoder',
        code: `${effect}const { decodeUnknownEffect: decode } = Schema; export const x = decode(P)(a);`,
        errors: reported('alias'),
      },
      {
        name: 'a codec held as a function',
        code: `${effect}const decode = (x: unknown) => Schema.decodeUnknownEffect(P)(x); export const x = [decode(a), decode(b)];`,
        errors: reported('codec'),
      },
      {
        name: 'an exported function that only decodes',
        code: `${effect}export const decode = (x: unknown) => { return Schema.decodeUnknownEffect(P)(x); };`,
        errors: reported('codec'),
      },
      {
        name: 'a helper that ends in a curried Effect call',
        code: `${effect}const load = (id) => Effect.map((row) => [row.a, row.b, row.c, row.d, row.e, row.f, row.g])(get(id, { a: b, c: d, e: f, g: h })); export const x = Effect.flatMap(load(1), go);`,
        errors: reported('hidden'),
      },
      {
        name: 'a held decoder imported by name',
        code: `import { decodeUnknownEffect } from 'effect/Schema'; const decode = decodeUnknownEffect(P); export const x = decode(a);`,
        errors: reported('codec'),
      },
      {
        name: 'a held operator imported by name',
        code: `import { mapError } from 'effect/Effect'; const toErr = mapError(f); export const x = y.pipe(toErr);`,
        errors: reported('operator'),
      },
      {
        name: 'a held flow',
        code: `import { Effect, flow } from 'effect'; const step = flow(Effect.map(a), Effect.flatMap(b)); export const x = y.pipe(step);`,
        errors: reported('operator'),
      },
      {
        name: 'a held flow of operators, used in a function',
        code: `import { Effect, flow } from 'effect'; const step = flow(Effect.map(a), Effect.flatMap(b)); export const x = (y) => y.pipe(step);`,
        errors: reported('operator'),
      },
      {
        name: 'a chain of conditions',
        code: `const ready = (x) => x.a && x.b && x.c && x.d && x.e; export const x = [ready(y)];`,
        errors: reported('helper'),
      },
      {
        name: 'a chain of fallbacks',
        code: `const name = (x) => x.a ?? x.b ?? x.c ?? x.d ?? ''; export const x = [name(y)];`,
        errors: reported('helper'),
      },
      {
        name: 'an async function awaited where it is used',
        code: `const load = async (id) => (await get(id)).body; export const x = async () => { const y = await load(1); return [y]; };`,
        errors: reported('helper'),
      },
      {
        name: 'an async callback',
        code: `${effect}const load = async () => (await get(1)).body; export const x = Effect.tryPromise(load);`,
        errors: reported('hidden'),
      },
      {
        name: 'a function that reads a property called arguments',
        code: 'const first = (call) => call.arguments; export const x = [first(a)];',
        errors: reported('helper'),
      },
      {
        name: 'a message that names the schema',
        code: `${effect}const decodeTokens = Schema.decodeUnknownEffect(SessionTokens); export const x = decodeTokens(a);`,
        errors: [
          {
            message:
              'Apply the codec where the value is, `Schema.decodeUnknownEffect(SessionTokens)(value)`, and keep only the schema at module level. Through "decodeTokens" the Effect rules cannot see what is decoded or where.',
          },
        ],
      },
      {
        name: 'a renamed Effect function in a pipeline',
        code: `${effect}const orDie = Effect.orDie; export const x = y.pipe(orDie);`,
        errors: reported('alias'),
      },
      {
        name: 'a held operator called directly',
        code: `${effect}const toError = Effect.mapError(wrap); export const x = [toError(y)];`,
        errors: reported('operator'),
      },
      {
        name: 'a held operator whose call runs later anyway',
        code: `${effect}const toError = Effect.mapError((e) => wrap(e)); export const x = (y) => y.pipe(toError);`,
        errors: reported('operator'),
      },
      {
        name: 'a callback that hides a tag dispatch from Effect',
        code: `${effect}const recover = (error) => { switch (error._tag) { case 'A': return Effect.die(error); case 'B': return Effect.fail(error); default: return Effect.void; } }; export const x = y.pipe(Effect.catch(recover));`,
        errors: reported('hidden'),
      },
      {
        name: 'a destructured literal',
        code: `const sum = ({ a, b }) => a + b; export const x = [sum({ a: 1, b: c })];`,
        errors: reported('helper'),
      },
      {
        name: 'a held decoder',
        code: `${effect}const decode = Schema.decodeUnknownEffect(P); export const x = [decode(a), decode(b)];`,
        errors: reported('codec'),
      },
      {
        name: 'a held decoder from a renamed namespace',
        code: "import * as S from 'effect/Schema'; const decode = S.decodeUnknownOption(P); export const x = decode(a);",
        errors: reported('codec'),
      },
      {
        name: 'an exported encoder',
        code: `${effect}export const encode = Schema.encodeEffect(P);`,
        errors: reported('codec'),
      },
      {
        name: 'a held operator',
        code: `${effect}const toDie = Effect.catch((e) => Effect.die(e)); export const x = y.pipe(toDie);`,
        errors: reported('operator'),
      },
      {
        name: 'a renamed Effect function',
        code: `${effect}const orDie = Effect.orDie; export const x = [orDie(a), orDie(b)];`,
        errors: reported('alias'),
      },
      {
        name: 'a renamed binding',
        code: "import { nameOf } from './names'; export const namespaceOf = nameOf;",
        errors: reported('alias'),
      },
      {
        name: 'a helper between two Effect calls',
        code: `${effect}const latest = (name) => Effect.map(fetchJson(name, Tags, { timeout: 1, retries: 2 }, [1, 2, 3], { a: b, c: d, e: f }, { g: h, i: j, k: l }), (tags) => tags.latest); export const x = (name) => Effect.map(latest(name), (version) => [name, version]);`,
        errors: reported('hidden'),
      },
      {
        name: 'a generator yielded by the one that holds it',
        code: `${effect}const load = (id) => Effect.gen(function* () { return yield* get(id); }); export const x = Effect.gen(function* () { const a = yield* load(1); return a; });`,
        errors: reported('hidden'),
      },
      {
        name: 'a small function',
        code: 'const f = (a) => a + 1; export const x = [f(1)];',
        errors: reported('helper'),
      },
      {
        name: 'a small function declaration',
        code: 'function f(a) { return a + 1; } export const x = [f(1)];',
        errors: reported('helper'),
      },
      {
        name: 'a named callback',
        code: `${effect}const toError = (cause) => new RepoError({ cause }); export const x = y.pipe(Effect.mapError(toError));`,
        errors: reported('hidden'),
      },
      {
        name: 'a small Effect.fnUntraced',
        code: `${effect}const f = Effect.fnUntraced(function* (a) { yield* go(a); }); export const x = f(1);`,
        errors: reported('helper'),
      },
      {
        name: 'a commented function, since the comment can move too',
        code: '// Better Auth calls it with the raw cookie.\nconst f = (a) => a + 1;\nexport const x = [f(1)];',
        errors: reported('helper'),
      },
    ],
  },
);
