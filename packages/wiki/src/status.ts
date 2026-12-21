import { Array, Option, Order, pipe, Schema, String } from 'effect';

import { proseLines } from './lines.ts';
import { fileOf, type Page, type Problem } from './pages.ts';
import { STATES } from './vocabulary.ts';

/** One `:Status[state]{date="..."}` marker, where it sits on its page. */
export interface Marker {
  readonly file: string;
  readonly line: number;
  readonly address: string;
  /** The heading the marker sits under; none above the first heading. */
  readonly heading: Option.Option<string>;
  readonly state: string;
  readonly date: string;
}

const MARKER = /:Status\[([^\]]*)\](?:\{[^}]*?date="([^"]*)"[^}]*\})?/gu;
const HEADING = /^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/u;

/** Every status marker on a page, in order. */
export const markersOf = (page: Page): ReadonlyArray<Marker> => {
  let heading = Option.none<string>();
  const found: Array<Marker> = [];

  for (const { line, text } of proseLines(page.source)) {
    const title = HEADING.exec(text)?.[1];

    if (title !== undefined)
      heading = Option.some(
        pipe(
          title,
          String.replaceAll(/:Status\[[^\]]*\](?:\{[^}]*\})?/gu, ''),
          String.trim,
        ),
      );

    for (const match of String.matchAll(MARKER)(text)) {
      found.push({
        file: fileOf(page),
        line,
        address: page.address,
        heading,
        state: match[1] ?? '',
        date: match[2] ?? '',
      });
    }
  }

  return found;
};

const isState = Schema.is(Schema.Literals(STATES));

/**
 * Markers whose state is not one of `STATES`. Their dates are checked by the
 * parser, against `Status`'s attribute schema.
 */
export const checkMarkers = (
  pages: ReadonlyArray<Page>,
): ReadonlyArray<Problem> =>
  pipe(
    Array.flatMap(pages, markersOf),
    Array.filter((marker) => !isState(marker.state)),
    Array.map(({ file, line, state }) => ({
      file,
      line,
      message: `Unknown status "${state}". A status is one of: ${Array.join(STATES, ', ')}.`,
    })),
  );

/** Every marker grouped by state, in `STATES` order, oldest first. */
export const markersByState = (pages: ReadonlyArray<Page>) => {
  const markers = Array.flatMap(pages, markersOf);

  return Array.flatMap(STATES, (state) => {
    const members = Array.sort(
      Array.filter(markers, (marker) => marker.state === state),
      Order.mapInput(Order.String, (marker: Marker) => marker.date),
    );

    return members.length === 0 ? [] : [{ state, markers: members }];
  });
};
