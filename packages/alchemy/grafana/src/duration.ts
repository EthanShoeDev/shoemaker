import * as Arr from 'effect/Array';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

const Unit = Schema.Literals(['s', 'm', 'h', 'd']);

const UNIT_SECONDS = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86_400,
} satisfies Record<typeof Unit.Type, number>;

const seconds = (duration: string) => {
  const parts = Arr.fromIterable(Str.matchAll(/(\d+)([smhd])/gu)(duration));
  const consumed = Arr.reduce(parts, 0, (sum, part) => sum + part[0].length);

  if (parts.length === 0 || consumed !== duration.length) return Option.none();

  return Option.some(
    Arr.reduce(
      parts,
      0,
      (sum, [, count, unit]) =>
        sum + Number(count) * (Schema.is(Unit)(unit) ? UNIT_SECONDS[unit] : 1),
    ),
  );
};

/**
 * A duration as Go's `time.Duration` prints it, the form Grafana stores:
 * `5m` is `5m0s`, `1d` is `24h0m0s`. Anything else is returned as it is.
 */
export const goDuration = (duration: string) =>
  Option.match(seconds(Str.trim(duration)), {
    onNone: () => duration,
    onSome: (total) => {
      const hours = Math.floor(total / 3600);
      const minutes = Math.floor((total % 3600) / 60);
      const rest = total % 60;

      if (hours > 0) return `${hours}h${minutes}m${rest}s`;

      if (minutes > 0) return `${minutes}m${rest}s`;

      return `${rest}s`;
    },
  });
