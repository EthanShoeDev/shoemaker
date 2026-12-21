import { Array, Option, Order, Schema, String } from 'effect';

import { sitePath } from './data.ts';

/** One page in the search index the build emits as `search.json`. */
export const SearchEntry = Schema.Struct({
  address: Schema.String,
  title: Schema.String,
  headings: Schema.Array(
    Schema.Struct({ text: Schema.String, slug: Schema.String }),
  ),
  text: Schema.String,
});

export type SearchEntry = typeof SearchEntry.Type;

export const SearchIndex = Schema.Array(SearchEntry);

export type SearchIndex = typeof SearchIndex.Type;

/** A page that matched, and the heading that matched best on it. */
export const Hit = Schema.Struct({
  address: Schema.String,
  title: Schema.String,
  heading: Schema.Option(Schema.String),
  href: Schema.String,
  score: Schema.Finite,
});

export type Hit = typeof Hit.Type;

const TITLE = 10;
const HEADING = 5;
const TEXT = 1;

const termsOf = (query: string) =>
  Array.filter(
    String.split(String.toLowerCase(query), /\s+/u),
    String.isNonEmpty,
  );

const includes = (text: string) => (term: string) =>
  String.includes(term)(String.toLowerCase(text));

/**
 * Pages holding every word of `query`, best first: a word in a title counts
 * most, then in a heading, then in the text. A page whose headings match
 * links to its best heading.
 */
export const search = (index: SearchIndex, query: string, limit = 10) => {
  const terms = termsOf(query);

  if (terms.length === 0) return [];

  const hits = Array.flatMap(index, (entry): ReadonlyArray<Hit> => {
    const inTitle = includes(entry.title);
    const inText = includes(entry.text);

    const matches = Array.filter(
      Array.map(entry.headings, (heading) => ({
        heading,
        matched: Array.filter(terms, includes(heading.text)).length,
      })),
      // The page's own title heading adds nothing to the hit.
      ({ heading, matched }) => matched > 0 && heading.text !== entry.title,
    );

    const best = Array.head(
      Array.sort(
        matches,
        Order.mapInput(
          Order.flip(Order.Number),
          (match: (typeof matches)[number]) => match.matched,
        ),
      ),
    );

    const inHeading = (term: string) =>
      Array.some(entry.headings, (heading) => includes(heading.text)(term));

    const found = Array.every(
      terms,
      (term) => inTitle(term) || inHeading(term) || inText(term),
    );

    if (!found) return [];

    const score = Array.reduce(terms, 0, (total, term) => {
      if (inTitle(term)) return total + TITLE;

      return total + (inHeading(term) ? HEADING : TEXT);
    });

    return [
      {
        address: entry.address,
        title: entry.title,
        heading: Option.map(best, ({ heading }) => heading.text),
        href: Option.match(best, {
          onNone: () => sitePath(entry.address),
          onSome: ({ heading }) => `${sitePath(entry.address)}#${heading.slug}`,
        }),
        score,
      },
    ];
  });

  return Array.take(
    Array.sort(
      hits,
      Order.combine(
        Order.mapInput(Order.flip(Order.Number), (hit: Hit) => hit.score),
        Order.mapInput(Order.String, (hit: Hit) => hit.title),
      ),
    ),
    limit,
  );
};
