import { Number, Option, Schema } from 'effect';

import { ICON_NAMES } from './icons.ts';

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

/** An icon from the wiki's built-in set. */
export const IconName = Schema.Literals(ICON_NAMES);

export const BadgeVariant = Schema.Literals([
  'default',
  'note',
  'tip',
  'success',
  'caution',
  'danger',
]);

export const BadgeSize = Schema.Literals(['small', 'medium', 'large']);

export const ButtonVariant = Schema.Literals([
  'primary',
  'secondary',
  'minimal',
]);

const Flag = Schema.Literals(['true', 'false']);

const icon = Schema.optionalKey(IconName);

/**
 * The standard block directives: `::Name{...}` on its own line, or a
 * `:::Name{...}` container around Markdown.
 */
export const blockDirectives = {
  Aside: Schema.Struct({
    type: Schema.optionalKey(AsideType),
    title: Schema.optionalKey(Text),
    icon,
  }),
  Steps: Schema.Struct({}),
  Tabs: Schema.Struct({ syncKey: Schema.optionalKey(Text) }),
  Tab: Schema.Struct({ label: Text, icon }),
  Details: Schema.Struct({ summary: Text }),
  Cards: Schema.Struct({ stagger: Schema.optionalKey(Flag) }),
  Card: Schema.Struct({ title: Text, icon }),
  LinkCard: Schema.Struct({
    title: Text,
    href: Text,
    description: Schema.optionalKey(Text),
  }),
  FileTree: Schema.Struct({}),
};

/**
 * The standard inline directives: `:Status[approved]{date="2026-12-21"}`,
 * `:Thread[label]{id="thread-id"}`, `:Badge[text]{variant="tip"}`,
 * `:Icon{name="rocket"}` and `:LinkButton[label]{href="/setup/"}`. A status
 * marker's state is its label, which `wiki check` holds to `STATES`.
 */
export const inlineDirectives = {
  Status: Schema.Struct({ date: CalendarDate }),
  Thread: Schema.Struct({ id: ThreadId }),
  Badge: Schema.Struct({
    variant: Schema.optionalKey(BadgeVariant),
    size: Schema.optionalKey(BadgeSize),
  }),
  Icon: Schema.Struct({ name: IconName, label: Schema.optionalKey(Text) }),
  LinkButton: Schema.Struct({
    href: Text,
    variant: Schema.optionalKey(ButtonVariant),
    icon,
  }),
};
