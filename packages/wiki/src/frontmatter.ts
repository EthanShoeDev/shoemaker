import { Array, Option, pipe, Schema, String } from 'effect';

const Text = Schema.String.check(Schema.isNonEmpty());

/** A commit id as `git rev-parse` prints it, or a prefix of one. */
export const Commit = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{7,40}$/u, {
    expected: 'a commit id (7 to 40 hex digits)',
  }),
);

/**
 * Every page's frontmatter. `effect/ui/html` reads flat `key: value` strings,
 * so `order` decodes from a string and `sources` is a comma-separated list of
 * paths or globs the repo's git tracks.
 */
export const Frontmatter = Schema.Struct({
  title: Text,
  description: Text,
  order: Schema.optionalKey(Schema.FiniteFromString),
  label: Schema.optionalKey(Text),
  sources: Schema.optionalKey(Text),
  verified: Schema.optionalKey(Commit),
});

export type Frontmatter = typeof Frontmatter.Type;

/** A page's `sources`, one path or glob each. */
export const sourcesOf = (frontmatter: Frontmatter) =>
  pipe(
    Option.fromNullishOr(frontmatter.sources),
    Option.match({
      onNone: () => [],
      onSome: (sources) =>
        pipe(
          String.split(sources, ','),
          Array.map(String.trim),
          Array.filter(String.isNonEmpty),
        ),
    }),
  );
