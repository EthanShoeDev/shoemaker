import playwright from 'eslint-plugin-playwright';
import testingLibrary from 'eslint-plugin-testing-library';
import type { ScopedConfigItem } from 'oxlint-flat-config';

import {
  declarationFiles,
  e2eFiles,
  entryFiles,
  routeFiles,
  testFiles,
  testingLibraryFiles,
  toolingFiles,
  vendoredFiles,
} from './globs.ts';
import { everyRuleOf } from './helpers.ts';
import type { OxlintRules } from './helpers.ts';

/** Ambient declaration files are scripts by design. */
export const declarationOverride = (
  files: Array<string> = declarationFiles,
): ScopedConfigItem => ({
  name: 'shoemaker/dts',
  files,
  rules: {
    // An `export {}` would turn `declare module` blocks into augmentations and
    // make their globals file-local.
    'import/unambiguous': 'off',
  },
});

/** The test-file offs every repo gets. */
const testRules: OxlintRules = {
  // Mock callbacks are often empty.
  'no-empty-function': 'off',
  // `await import()` after vi.mock is the standard load; the reason is always the same.
  'dynamic-import/no-unexplained-dynamic-import': 'off',
  // Unique fixture ids are not the behaviour under test.
  'effecttsgo/crypto-random-uuid': 'off',
  // Same as crypto-random-uuid.
  'effecttsgo/crypto-random-uuid-in-effect': 'off',
  // Same as crypto-random-uuid.
  'effecttsgo/global-random': 'off',
  // Playwright specs and canaries talk to the server directly.
  'effecttsgo/global-fetch': 'off',
  // Shared suites take any layer and fixtures mint arbitrary-error effects.
  'effecttsgo/any-unknown-in-error-context': 'off',
  // Harness, perf and spec output goes to the runner's console.
  'effecttsgo/global-console': 'off',
  // Fixtures are literal dates; timing assertions read the wall clock.
  'effecttsgo/global-date-in-effect': 'off',
  // Each case provides its own layers.
  'effecttsgo/strict-effect-provide': 'off',
  // Fixtures spell out tagged records and third-party error shapes structurally.
  'anti-slop-effect/no-manual-tagged-construction': 'off',
  // A test is an entry point: the runner runs its Effects.
  'effect-edges/effect-run-at-edges': 'off',
  // A fixture that cannot fail has nothing to type, and a broken one should
  // stop the test as a defect.
  'effect-failures/no-effect-die': 'off',
  // Same as no-effect-die.
  'effect-failures/no-effect-or-die': 'off',
  // Doubles throw what the code under test must survive.
  'effect-failures/no-throw-in-effect': 'off',
  // Assertions on what a call throws.
  'effect-failures/no-try-catch': 'off',
  // Steps a test takes in order, one assertion after another.
  'effect-loops/no-yield-in-loop': 'off',
  // Fixtures log whatever the code under test is made to see.
  'effect-logs/log-event-name': 'off',
};

/** The test-file offs of a React repo. */
const reactTestRules: OxlintRules = {
  // Playwright's `use()` and other non-hook `use*` helpers.
  'react/rules-of-hooks': 'off',
  // Test doubles record what they render into module-level probes.
  'react/globals': 'off',
  // Same as react/globals.
  'react/immutability': 'off',
};

/** Test files: fixtures, doubles and harness output. */
export const testOverride = ({
  files = testFiles,
  react = false,
}: { files?: Array<string>; react?: boolean } = {}): ScopedConfigItem => ({
  name: 'shoemaker/tests',
  files,
  rules: react ? { ...testRules, ...reactTestRules } : testRules,
});

/** Entry points: the only files that run an Effect; see entryFiles. */
export const entryOverride = (
  files: Array<string> = entryFiles,
): ScopedConfigItem => ({
  name: 'shoemaker/entry-points',
  files,
  rules: {
    // Where the program starts, so where its Effect runs.
    'effect-edges/effect-run-at-edges': 'off',
  },
});

/** Tool configs and plugins loaded by other tools; see toolingFiles. */
export const toolingOverride = (
  files: Array<string> = toolingFiles,
): ScopedConfigItem => ({
  name: 'shoemaker/node-tooling',
  files,
  rules: {
    // Tooling touches the filesystem and child processes directly.
    'effecttsgo/node-builtin-import': 'off',
    // A CLI's report is its stdout.
    'effecttsgo/global-console': 'off',
    // Plain fetch outside Effect code in one-off scripts; Effect code still
    // goes through HttpClient (global-fetch-in-effect).
    'effecttsgo/global-fetch': 'off',
    // Scripts stamp reports and file names with the wall clock; nothing
    // replays them under a TestClock.
    'effecttsgo/global-date-in-effect': 'off',
    // Scripts load optional SDKs on demand; the reason is the same everywhere.
    'dynamic-import/no-unexplained-dynamic-import': 'off',
    // Report rows are ad-hoc tagged literals.
    'anti-slop-effect/no-manual-tagged-construction': 'off',
    // Tooling has no Effect runtime to fail into; oxlint and vite call it
    // synchronously.
    'effect-failures/no-try-catch': 'off',
    // A tool's log is its report to whoever ran it, read and not queried.
    'effect-logs/log-event-name': 'off',
  },
});

/**
 * Vendored upstream code keeps the upstream's form, even where it trips a
 * rule of ours: a refresh must stay a diff against upstream, so the lint
 * config absorbs the difference rather than the vendored file.
 */
export const vendoredOverride = (
  files: Array<string> = vendoredFiles,
): ScopedConfigItem => ({
  name: 'shoemaker/vendored',
  files,
  rules: {
    // `Provider.effect(…, Effect.gen(…))` bodies that only build closures.
    'require-yield': 'off',
    // `Effect.fail(new TaggedError(…))`.
    'effecttsgo/unnecessary-fail-yieldable-error': 'off',
    // `.pipe(spawner.spawn)`.
    'effecttsgo/return-effect-in-gen': 'off',
    // Nested combinator calls in upstream form.
    'effecttsgo/missed-pipeable-opportunity': 'off',
    // Upstream picks its own parsers.
    'no-restricted-imports': 'off',
    // `import` after an `export … from` block.
    'import/first': 'off',
    // `process.env` in upstream credential providers inside Effect code.
    'effecttsgo/process-env-in-effect': 'off',
    // `Redacted.Redacted<string>`.
    'typescript/no-unnecessary-type-arguments': 'off',
    // Upstream passes methods unbound.
    'typescript/unbound-method': 'off',
    // Overload pairs.
    'typescript/unified-signatures': 'off',
    // `typeof x === 'string'` narrowing in upstream code.
    'anti-slop/no-runtime-typeof': 'off',
    // `(value: object)` helpers.
    'anti-slop/no-object-parameters': 'off',
    // `error._tag === …` predicates in `Effect.retry` while-clauses.
    'anti-slop-effect/no-manual-tag-comparison': 'off',
    // `Effect.catchIf((e) => e._tag === …)` in upstream form.
    'anti-slop-effect/no-manual-effect-error-tag': 'off',
    // Upstream fetchers call fetch inside Effect code.
    'effecttsgo/global-fetch-in-effect': 'off',
    // `node:crypto` hashes in upstream resource ids.
    'effecttsgo/node-builtin-import': 'off',
    // `new SomeError({ … })` for Schema.TaggedErrorClass errors.
    'effecttsgo/new-schema-class': 'off',
    // Upstream erases requirements with `as Effect.Effect<…>`.
    'effecttsgo/unsafe-effect-type-assertion': 'off',
    // `import { X } …; export { X }` re-exports.
    'unicorn/prefer-export-from': 'off',
    // In-place `.sort()` on freshly built arrays.
    'unicorn/no-array-sort': 'off',
    // Upstream keeps its own helpers and names.
    'indirection/no-needless-indirection': 'off',
    // Upstream decides where it leaves its Effect.
    'detached-run/no-detached-effect-run': 'off',
    // Upstream's blank lines are its own; an autofix would make every refresh
    // a whitespace diff.
    'anti-slop/require-readable-spacing': 'off',
    // Upstream decides how it runs, fails and loops, and names its errors.
    'effect-edges/effect-run-at-edges': 'off',
    // Same as effect-run-at-edges.
    'effect-failures/no-effect-die': 'off',
    // Same as effect-run-at-edges.
    'effect-failures/no-effect-or-die': 'off',
    // Same as effect-run-at-edges.
    'effect-failures/no-throw-in-effect': 'off',
    // Same as effect-run-at-edges.
    'effect-failures/no-try-catch': 'off',
    // Same as effect-run-at-edges.
    'effect-loops/no-yield-in-loop': 'off',
    // Same as effect-run-at-edges.
    'effect-logs/log-event-name': 'off',
    // Same as effect-run-at-edges.
    'error-tags/deterministic-error-tag': 'off',
  },
});

/** Playwright specs: every eslint-plugin-playwright rule at error. */
export const playwrightOverride = (
  files: Array<string> = e2eFiles,
): ScopedConfigItem => ({
  name: 'shoemaker/playwright',
  files,
  rules: {
    // `test`/`expect` come from @playwright/test, not vitest.
    'vitest/prefer-importing-vitest-globals': 'off',
    // Playwright test and `toPass` callbacks are Promise-based; there is no Effect runner.
    'effecttsgo/async-function': 'off',
    ...everyRuleOf('playwright', playwright),
    // expect.soft everywhere would let a failed step keep driving the page.
    'playwright/require-soft-assertions': 'off',
    // Timeouts are tuned per call; a constant per value adds nothing.
    'playwright/no-magic-timeouts': 'off',
    // Suites are selected by project and testMatch, not tags.
    'playwright/require-tags': 'off',
    // Same as vitest/require-top-level-describe.
    'playwright/require-top-level-describe': 'off',
    // Same as vitest/max-expects.
    'playwright/max-expects': 'off',
    // Custom elements and structural selectors have no role/text handle.
    'playwright/no-raw-locators': 'off',
    // `.first()`/`.nth()` address repeated rows and cards.
    'playwright/no-nth-methods': 'off',
    // Same as vitest/no-conditional-in-test.
    'playwright/no-conditional-in-test': 'off',
    // Same as vitest/no-conditional-expect.
    'playwright/no-conditional-expect': 'off',
    // Setup projects and flows end in navigation or state, not an expect.
    'playwright/prefer-ending-with-an-expect': 'off',
    // `test.skip(condition, reason)` gates environment-dependent suites.
    'playwright/no-skipped-test': 'off',
    // `test.slow()` triples the timeout for the flows that need it.
    'playwright/no-slowed-test': 'off',
    // Same as vitest/prefer-lowercase-title.
    'playwright/prefer-lowercase-title': 'off',
    // Same as vitest/prefer-strict-equal.
    'playwright/prefer-strict-equal': 'off',
    // Same as vitest/expect-expect.
    'playwright/expect-expect': 'off',
    // Same as vitest/require-hook.
    'playwright/require-hook': 'off',
    // Same as vitest/no-hooks.
    'playwright/no-hooks': 'off',
    // Same as vitest/require-to-throw-message.
    'playwright/require-to-throw-message': 'off',
  },
});

/** Testing Library component tests: every rule at error. */
export const testingLibraryOverride = (
  files: Array<string> = testingLibraryFiles,
): ScopedConfigItem => ({
  name: 'shoemaker/testing-library',
  files,
  rules: {
    ...everyRuleOf('testing-library', testingLibrary),
    // Conflicts with prefer-explicit-assert, which we keep.
    'testing-library/prefer-implicit-assert': 'off',
  },
});

/** TanStack Router file routes. */
export const routesOverride = (
  files: Array<string> = routeFiles,
): ScopedConfigItem => ({
  name: 'shoemaker/routes',
  files,
  rules: {
    // File routes export `Route` beside their component by contract; the
    // router plugin, not React Fast Refresh, owns their hot reload.
    'react/only-export-components': 'off',
  },
});
