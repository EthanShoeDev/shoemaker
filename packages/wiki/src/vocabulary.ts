import { Number, Option, Schema } from 'effect';

const Text = Schema.String.check(Schema.isNonEmpty());

/** Whether `text` is a real `YYYY-MM-DD` calendar date. */
export const isCalendarDate = (text: string) =>
  Option.match(Option.fromNullishOr(/^(\d{4})-(\d{2})-(\d{2})$/u.exec(text)), {
    onNone: () => false,
    onSome: ([, year = '', month = '', day = '']) =>
      Number.between({ minimum: 1, maximum: 12 })(globalThis.Number(month)) &&
      Number.between({
        minimum: 1,
        maximum: daysIn(globalThis.Number(year), globalThis.Number(month)),
      })(globalThis.Number(day)),
  });

const daysIn = (year: number, month: number) => {
  if (month === 2)
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;

  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
};

export const CalendarDate = Schema.String.check(
  Schema.makeFilter((text: string) => isCalendarDate(text), {
    expected: 'a real calendar date, YYYY-MM-DD',
  }),
);

/** Where a piece of work stands. A status marker names one. */
export const STATES = [
  'idea',
  'proposed',
  'approved',
  'building',
  'done',
  'partial',
  'blocked',
  'dropped',
] as const;

export type State = (typeof STATES)[number];

/**
 * The board's limit on a thread id's length (`LIMITS.id` in
 * `shoemaker-board`; a test holds the two together), so a reference is
 * checked without depending on the board.
 */
export const THREAD_ID_MAX = 200;

export const ThreadId = Schema.String.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(THREAD_ID_MAX),
);

export const AsideType = Schema.Literals(['note', 'tip', 'caution', 'danger']);

/**
 * The standard block directives: `::Name{...}` on its own line, or a
 * `:::Name{...}` container around Markdown.
 */
export const blockDirectives = {
  Aside: Schema.Struct({
    type: Schema.optionalKey(AsideType),
    title: Schema.optionalKey(Text),
  }),
  Steps: Schema.Struct({}),
  Tabs: Schema.Struct({}),
  Tab: Schema.Struct({ label: Text }),
  Details: Schema.Struct({ summary: Text }),
  Cards: Schema.Struct({}),
  Card: Schema.Struct({ title: Text }),
  LinkCard: Schema.Struct({
    title: Text,
    href: Text,
    description: Schema.optionalKey(Text),
  }),
  FileTree: Schema.Struct({}),
};

/**
 * The standard inline directives: `:Status[approved]{date="2026-12-21"}`
 * and `:Thread[label]{id="thread-id"}`. A status marker's state is its label,
 * which `wiki check` holds to `STATES`.
 */
export const inlineDirectives = {
  Status: Schema.Struct({ date: CalendarDate }),
  Thread: Schema.Struct({ id: ThreadId }),
};
