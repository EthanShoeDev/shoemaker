import antiSlop from 'shoemaker-oxlint-plugins/vendor/anti-slop';
import antiSlopEffect from 'shoemaker-oxlint-plugins/vendor/anti-slop/effect';

import { effectTsgoRules, everyRuleOf } from '../helpers.ts';
import type { OxlintRules } from '../helpers.ts';

// Offs must follow the spreads; a spread re-enables anything above it.

/** Effect rules, all elevated from the presets' warn/error to error. */
export const effect: OxlintRules = {
  ...effectTsgoRules,
  // Stricter twin of typescript/strict-boolean-expressions (which is on): it
  // also rejects `if (option)`-style nullable-object checks, the idiom here.
  'effecttsgo/strict-boolean-expressions': 'off',
  // Library-author rule: it wants a data-last overload on every exported
  // function, including plain app helpers like `between(a, b)`.
  'effecttsgo/missing-pipeable-signature': 'off',
  // Flags every use of a module still tagged unstable (effect/cli,
  // effect/http, effect/reactivity, effect/persistence, effect/sql), which is
  // the chosen stack; it marks upstream maturity, not a defect at the call site.
  'effecttsgo/unstable-api-usage': 'off',
  // Same for single APIs tagged experimental (Glob, TextDiff, all of Effect
  // UI): new Effect APIs are used on purpose, and Effect is pinned exactly.
  'effecttsgo/experimental-api-usage': 'off',
  // Companion to unstable-api-usage: reports exports whose types expose those
  // same unstable modules.
  'effecttsgo/api-stability-leak': 'off',
  // Vite, Expo and plain scripts read process.env directly (filled by alchemy-shell).
  'effecttsgo/process-env': 'off',
  // Effect code reads environment variables through Config rather than process.env.
  'effecttsgo/process-env-in-effect': 'error',
  // Since @effect/tsgo 0.78.0 (tsgo #1185) it reports stale errors as
  // "Missing 'unknown'" at random; the type check still reports real misses.
  'effecttsgo/missing-layer-context': 'off',
};

/** The custom rules from shoemaker-oxlint-plugins that apply everywhere. */
export const custom: OxlintRules = {
  // effecttsgo/global-console and global-console-in-effect own console use;
  // both rules on would report every call twice.
  'no-console': 'off',
  // Every disable directive carries a reason.
  'disable-comments/require-description': 'error',
  // Relative imports stay inside their package.
  'import-boundaries/no-cross-package-relative-imports': 'error',
  // A dynamic import() must carry a `dynamic-import -- reason` comment.
  'dynamic-import/no-unexplained-dynamic-import': 'error',
  // A held codec, a second name or a small helper used once hides its code
  // from the Effect rules, which match whole expressions.
  'indirection/no-needless-indirection': 'error',
  // effecttsgo/run-effect-inside-effect stops at a function's name and at the
  // callbacks of Effect's operators; this one goes on from there.
  'detached-run/no-detached-effect-run': 'error',
  // Effect's exports keep their own names (`Array`, not `Arr`); the native
  // global is `globalThis.Array`.
  'effect-imports/no-renamed-effect-import': 'error',
  // Only an entry point runs an Effect; it says so with a disable comment.
  'effect-edges/effect-run-at-edges': 'error',
  // Failures stay typed: a defect hides them from the error channel.
  'effect-failures/no-effect-die': 'error',
  // Same as no-effect-die, for every failure at once.
  'effect-failures/no-effect-or-die': 'error',
  // A throw in Effect code is a defect too.
  'effect-failures/no-throw-in-effect': 'error',
  // Effect.try and the error channel replace try statements.
  'effect-failures/no-try-catch': 'error',
  // Effect.forEach runs a collection's Effects, concurrently when asked.
  'effect-loops/no-yield-in-loop': 'error',
  // A log names its event and carries its values as fields, so a query finds it.
  'effect-logs/log-event-name': 'error',
  // Two packages' `NotFound` errors never share a `_tag`.
  'error-tags/deterministic-error-tag': 'error',
};

/** anti-slop (vendored jsPlugin), every rule at error minus the rejected ones. */
export const antiSlopRules: OxlintRules = {
  ...everyRuleOf('anti-slop', antiSlop),
  ...everyRuleOf('anti-slop-effect', antiSlopEffect),
  // `make*` is an ordinary factory prefix (makeLayer, makeTestClient), not a
  // service-constructor marker.
  'anti-slop-effect/no-service-constructor-imports': 'off',
};
