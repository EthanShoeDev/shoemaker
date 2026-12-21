import type { OxlintRules } from '../helpers.ts';

// Every rule entry carries its reason on the line above it. Do not add a rule
// change without one, and do not delete the reasons.

/** Rules that would fight the formatter. */
export const ownedByOxfmt: OxlintRules = {
  // oxfmt `sortImports` orders imports.
  'sort-imports': 'off',
  // oxfmt emits `import { type X }`, which this rule rewrites.
  'typescript/consistent-type-imports': 'off',
  // Same oxfmt conflict as consistent-type-imports.
  'import/consistent-type-specifier-style': 'off',
  // `import type` beside `import` from one module is the oxfmt-compatible split.
  'no-duplicate-imports': 'off',
  // oxfmt lowercases hex digits (0x7B → 0x7b).
  'unicorn/number-literal-case': 'off',
};

/** Size and complexity budgets: judged in review, not counted. */
export const budgets: OxlintRules = {
  // File length is not a defect.
  'max-lines': 'off',
  // Function length is judged in review.
  'max-lines-per-function': 'off',
  // Statement counts are judged in review.
  'max-statements': 'off',
  // Nesting depth is judged in review.
  'max-depth': 'off',
  // Parameter counts are judged in review.
  'max-params': 'off',
  // Co-located classes (a service and its errors) belong in one file.
  'max-classes-per-file': 'off',
  // Cyclomatic complexity is judged in review.
  complexity: 'off',
  // Short names (i, p, fn) are fine in callbacks.
  'id-length': 'off',
  // Import counts are not a defect.
  'import/max-dependencies': 'off',
  // pipe/compose chains nest by design.
  'unicorn/max-nested-calls': 'off',
};

/** Style opinions these codebases reject. */
export const style: OxlintRules = {
  // Ternaries are the expression-level conditional.
  'no-ternary': 'off',
  // Nested ternaries are sometimes the clearest option.
  'no-nested-ternary': 'off',
  // unicorn twin of no-nested-ternary.
  'unicorn/no-nested-ternary': 'off',
  // `if (!x)` is often clearer than an else branch.
  'no-negated-condition': 'off',
  // unicorn twin of no-negated-condition.
  'unicorn/no-negated-condition': 'off',
  // if/else is often clearer than a ternary in scripts.
  'unicorn/prefer-ternary': 'off',
  // Single-line guards read better without braces.
  curly: 'off',
  // Merged `const a = 1, b = 2` declarations hurt readability.
  'one-var': 'off',
  // Logical grouping (id → foreign keys → data) beats alphabetical.
  'sort-keys': 'off',
  // lo/hi and similar pairs read in their conventional order.
  'sort-vars': 'off',
  // Comment casing is not a defect.
  'capitalized-comments': 'off',
  // Trailing comments are used sparingly and deliberately.
  'no-inline-comments': 'off',
  // TODO/FIXME are used deliberately.
  'no-warning-comments': 'off',
  // `continue` keeps loop bodies flat.
  'no-continue': 'off',
  // `i++` in loops.
  'no-plusplus': 'off',
  // `undefined` is a normal value here.
  'no-undefined': 'off',
  // JSON payloads, DB rows and React renders carry null.
  'unicorn/no-null': 'off',
  // `let x;` assigned in branches is fine.
  'init-declarations': 'off',
  // Property access is often clearer than destructuring.
  'prefer-destructuring': 'off',
  // Declarations and expressions both used.
  'func-style': 'off',
  // Named function expressions are not worth the verbosity.
  'func-names': 'off',
  // `memo(function Name() {})` keeps the component name in devtools and
  // stack traces; an arrow there is anonymous.
  'prefer-arrow-callback': ['error', { allowNamedFunctions: true }],
  // Literal numbers read fine where a named constant would be noise.
  'no-magic-numbers': 'off',
  // 1000 and 1_000 are both readable.
  'unicorn/numeric-separators-style': 'off',
  // String.raw reads worse than an escaped regex source.
  'unicorn/prefer-string-raw': 'off',
  // `!!x` is idiomatic.
  'no-implicit-coercion': 'off',
  // Sequential awaits are deliberate pacing (ordered IO, backpressure).
  'no-await-in-loop': 'off',
  // reduce is a valid functional pattern.
  'unicorn/no-array-reduce': 'off',
  // forEach is used where a for-of would be noise.
  'unicorn/no-array-for-each': 'off',
  // Passing a function reference to map/filter is the Effect style.
  'unicorn/no-array-callback-reference': 'off',
  // Hoisting to outer scope breaks closures we want.
  'unicorn/consistent-function-scoping': 'off',
  // Per-module import style is not worth enforcing.
  'unicorn/import-style': 'off',
  // Array.from(iterable) is explicit about intent.
  'unicorn/prefer-spread': 'off',
  // `{ ...x, y }` inside map is the immutable idiom; the fix is in-place mutation.
  'oxc/no-map-spread': 'off',
  // parseInt('12px') !== Number('12px'); the rewrite is not semantics-preserving.
  'unicorn/prefer-number-coercion': 'off',
  // The `u` flag changes escaping rules; not worth the churn.
  'require-unicode-regexp': 'off',
  // Named groups add verbosity to short regexes.
  'prefer-named-capture-group': 'off',
  // Short callback names (p, path, client) shadow deliberately.
  'no-shadow': 'off',
  // Helpers follow route/config declarations by convention.
  'no-use-before-define': 'off',
  // Effect service classes have methods without `this`.
  'class-methods-use-this': 'off',
  // useRef<T>(undefined) and explicit-undefined returns are intentional.
  'unicorn/no-useless-undefined': 'off',
  // `window` is the SSR-vs-client discriminator; `self` is the worker global.
  'unicorn/prefer-global-this': 'off',
  // `void promise` is the fire-and-forget idiom; allowAsStatement misses the arrow form.
  'no-void': 'off',
  // `utf-8`, the form Bun and Node document.
  'unicorn/text-encoding-identifier-case': ['error', { withDash: true }],
};

/** TypeScript: inferred types and TS-native shapes. */
export const typescript: OxlintRules = {
  // Inferred return types are the convention.
  'typescript/explicit-function-return-type': 'off',
  // Same as explicit-function-return-type.
  'typescript/explicit-module-boundary-types': 'off',
  // Public by default is fine.
  'typescript/explicit-member-accessibility': 'off',
  // interface and type both used as appropriate.
  'typescript/consistent-type-definitions': 'off',
  // Array<T> and T[] both used as appropriate.
  'typescript/array-type': 'off',
  // Constructor parameter properties are a legitimate style.
  'typescript/parameter-properties': 'off',
  // `onClick={() => setState(x)}` and cleanup returns would all need braces.
  'typescript/no-confusing-void-expression': 'off',
  // Sibling of no-confusing-void-expression, off for the same reason.
  'typescript/strict-void-return': 'off',
  // Would require readonly-deep types on every parameter.
  'typescript/prefer-readonly-parameter-types': 'off',
  // Effect code returns promises from non-async wrappers.
  'typescript/promise-function-async': 'off',
  // Fights unicorn/prefer-logical-operator-over-ternary when || is intentional.
  'typescript/prefer-nullish-coalescing': 'off',
  // Type-aware assertions are used deliberately at JSON/AST boundaries;
  // anti-slop/no-chained-type-assertions still gates the evidence-free
  // `as unknown as` form.
  'typescript/no-unsafe-type-assertion': 'off',
  // `string & {}` preserves autocomplete while allowing any string.
  'typescript/ban-types': 'off',
  // `Effect<A | void>` and void-in-generic are valid Effect shapes.
  'typescript/no-invalid-void-type': 'off',
  // Top-level `import type` is erased by bundlers; inline `import { type X }`
  // leaves an empty import that still executes side effects.
  'typescript/no-import-type-side-effects': 'error',
  // typescript/switch-exhaustiveness-check owns switch completeness; a
  // `default` on an exhaustive union switch would hide a new member from it.
  'default-case': 'off',
  // Async handlers in JSX attributes (onClick, onSubmit) are a normal React pattern.
  'typescript/no-misused-promises': [
    'error',
    { checksVoidReturn: { attributes: false } },
  ],
  // The non-null assertion (`!`) silently bypasses strict null checks. Narrow
  // with Effect instead: `Option.fromNullable(x)` + `Option.match`/`getOrElse`,
  // `Predicate.isNotNullable`, or `effect/Schema` for validated parsing.
  'typescript/no-non-null-assertion': 'error',
};

/** Effect-shaped code the generic rules misread. */
export const effectIdioms: OxlintRules = {
  // Effect constructors are capitalized calls without `new` (Schema.Struct, Layer.succeed).
  'new-cap': 'off',
  // Fires on `extends Schema.TaggedError<X>()(…)` because the callee ends in Error.
  'unicorn/throw-new-error': 'off',
  // Data-first `Effect.flatMap(x, f)` looks like `arr.flatMap(f, thisArg)`.
  'unicorn/no-array-method-this-argument': 'off',
  // Effect errors are Schema/Data classes, not Error subclasses.
  'unicorn/custom-error-definition': 'off',
  // A trailing `yield*` in Effect.gen is the return value; oxc-project/oxc#21159 not planned.
  'typescript/consistent-return': 'off',
  // Effect's `_tag`; leading underscores mark intentionally-unused bindings.
  'no-underscore-dangle': 'off',
  // TypeScript declaration merging (`export const X = Schema.Literals(…)` beside
  // `export type X = typeof X.Type`); the rule has no ignoreDeclarationMerge option.
  'no-redeclare': 'off',
};

/** Promises: boundary code only. */
export const promises: OxlintRules = {
  // `.then` side-effect chains at the boundary need no return.
  'promise/always-return': 'off',
  // effecttsgo/new-promise owns this (pointing at Effect.callback); both on
  // would report every call twice.
  'promise/avoid-new': 'off',
  // Event handlers, workers and streams take callbacks.
  'promise/prefer-await-to-callbacks': 'off',
  // Promise chains at the boundary; Effect owns the rest.
  'promise/prefer-await-to-then': 'off',
  // effecttsgo/async-function owns this (pointing at Effect.gen); both on
  // would report every function twice.
  'oxc/no-async-await': 'off',
  // Every target supports optional chaining.
  'oxc/no-optional-chaining': 'off',
  // Every target supports object rest/spread.
  'oxc/no-rest-spread-properties': 'off',
};

/** Modules and imports. */
export const modules: OxlintRules = {
  // Route and config files export default by contract.
  'import/no-default-export': 'off',
  // Named exports are the convention.
  'import/prefer-default-export': 'off',
  // Named exports are the convention.
  'import/no-named-export': 'off',
  // Config files export anonymous objects by convention.
  'import/no-anonymous-default-export': 'off',
  // Exports sit beside their definitions.
  'import/exports-last': 'off',
  // Exports sit beside their definitions.
  'import/group-exports': 'off',
  // Local modules are imported as namespaces (`import * as Db from './db.ts'`),
  // and Alchemy-style code imports Effect a module at a time. For Effect
  // itself, effecttsgo/prefer-barrel-import asks for `import { X } from 'effect'`.
  'import/no-namespace': 'off',
  // In-package parent imports are normal; cross-package ones are caught by import-boundaries.
  'import/no-relative-parent-imports': 'off',
  // Tooling imports node builtins; effecttsgo/node-builtin-import covers the ones with Effect counterparts.
  'import/no-nodejs-modules': 'off',
  // Side-effect imports: CSS, polyfills, test setup.
  'import/no-unassigned-import': 'off',
  // Package index barrels are the public surface of each workspace package.
  'oxc/no-barrel-file': 'off',
  // Scripts and build tooling use sync fs deliberately.
  'node/no-sync': 'off',
  // Scripts rely on top-level await.
  'node/no-top-level-await': 'off',
  // env-access/no-raw-env-access owns this, names the env package and also
  // covers import.meta.env; both on would report every read twice.
  'node/no-process-env': 'off',
};

/** JSDoc: TypeScript carries the types. */
export const jsdoc: OxlintRules = {
  // Parameter types and names come from the signature.
  'jsdoc/require-param': 'off',
  // Return types come from the signature.
  'jsdoc/require-returns': 'off',
  // TypeScript carries the parameter type.
  'jsdoc/require-param-type': 'off',
  // TypeScript carries the return type.
  'jsdoc/require-returns-type': 'off',
  // TypeScript carries the property type.
  'jsdoc/require-property-type': 'off',
  // TypeScript carries the thrown type.
  'jsdoc/require-throws-type': 'off',
  // `@scope/…` package names in comments read as tags.
  'jsdoc/check-tag-names': 'off',
};

/** Tests (vitest plugin). */
export const vitest = (testBlocks: ReadonlyArray<string>): OxlintRules => ({
  // Vitest's `expect(actual, message)` takes two arguments.
  'vitest/valid-expect': ['error', { maxArgs: 2 }],
  // @effect/vitest blocks count as test blocks; see effectVitestTestBlocks.
  'vitest/no-standalone-expect': [
    'error',
    { additionalTestBlockFunctions: [...testBlocks] },
  ],
  // Every test would need expect.assertions(n).
  'vitest/prefer-expect-assertions': 'off',
  // vitest config owns the timeout.
  'vitest/require-test-timeout': 'off',
  // toEqual's structural comparison is what fixtures want; toStrictEqual where undefined-vs-missing matters.
  'vitest/prefer-strict-equal': 'off',
  // toBe(true) reads better than toBeTruthy() on a boolean.
  'vitest/prefer-to-be-truthy': 'off',
  // Same as prefer-to-be-truthy.
  'vitest/prefer-to-be-falsy': 'off',
  // toBeTruthy on a non-empty string or present object is the right matcher.
  'vitest/prefer-strict-boolean-matchers': 'off',
  // We import vitest APIs explicitly; vitest/prefer-importing-vitest-globals enforces that.
  'vitest/no-importing-vitest-globals': 'off',
  // Conflicts with vitest/prefer-called-once, which we keep.
  'vitest/prefer-called-times': 'off',
  // Arbitrary limit.
  'vitest/max-expects': 'off',
  // Top-level setup in test files is fine.
  'vitest/require-hook': 'off',
  // Conditionals drive parameterized behavior.
  'vitest/no-conditional-in-test': 'off',
  // Same as no-conditional-in-test.
  'vitest/no-conditional-expect': 'off',
  // String titles are the convention.
  'vitest/prefer-describe-function-title': 'off',
  // vi.fn() infers from its assignment.
  'vitest/require-mock-type-parameters': 'off',
  // The dynamic-import form conflicts with our vitest typings.
  'vitest/prefer-import-in-mock': 'off',
  // Not every test file needs a describe.
  'vitest/require-top-level-describe': 'off',
  // Titles are sentences and identifiers; casing is not a defect.
  'vitest/prefer-lowercase-title': 'off',
  // beforeEach/afterEach are a valid pattern.
  'vitest/no-hooks': 'off',
  // vitest files use `it`, Playwright specs use `test`; the rule cannot tell them apart.
  'vitest/consistent-test-it': 'off',
  // .test and .spec both used.
  'vitest/consistent-test-filename': 'off',
  // `expect(await x)` reads better beside Effect-aware tests.
  'vitest/prefer-expect-resolves': 'off',
  // for-of is clearer than it.each for parameterized tests with conditional logic.
  'vitest/prefer-each': 'off',
  // Benchmarks, vi.waitUntil and no-throw tests assert implicitly.
  'vitest/expect-expect': 'off',
  // Dynamic titles for parameterized tests.
  'vitest/valid-title': 'off',
  // toThrow() alone asserts the throw.
  'vitest/require-to-throw-message': 'off',
  // Blank-line layout is not a lint concern.
  'vitest/padding-around-test-blocks': 'off',
  // Same as padding-around-test-blocks.
  'vitest/padding-around-after-all-blocks': 'off',
  // Same as padding-around-test-blocks.
  'vitest/padding-around-after-each-blocks': 'off',
  // Same as padding-around-test-blocks.
  'vitest/padding-around-all': 'off',
  // Same as padding-around-test-blocks.
  'vitest/padding-around-before-all-blocks': 'off',
  // Same as padding-around-test-blocks.
  'vitest/padding-around-before-each-blocks': 'off',
  // Same as padding-around-test-blocks.
  'vitest/padding-around-describe-blocks': 'off',
  // Same as padding-around-test-blocks.
  'vitest/padding-around-expect-groups': 'off',
});
