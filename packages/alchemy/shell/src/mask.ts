import * as Arr from 'effect/Array';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Record from 'effect/Record';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

export const MIN_MASK_LENGTH = 8;
export const REDACTED = '<redacted>';

const longestFirst = (values: Iterable<string>) =>
  Arr.sortWith(
    new Set(values),
    (value) => value.length,
    Order.flip(Order.Number),
  );

/**
 * Distinct loaded secret values eligible for masking (>= 8 chars), ordered
 * longest-first so a longer value always wins over a shorter prefix.
 */
export const maskableValues = (
  loaded: Readonly<Record<string, string>>,
): ReadonlyArray<string> =>
  longestFirst(
    Arr.filter(
      Record.values(loaded),
      (value) => value.length >= MIN_MASK_LENGTH,
    ),
  );

export interface StreamMasker {
  readonly push: (chunk: string) => string;
  readonly flush: () => string;
}

/**
 * Stateful streaming masker that keeps a carry-over tail of (maxLen - 1)
 * characters between chunks so values split across arbitrary writes are still
 * replaced with `<redacted>`.
 */
export const makeStreamMasker = (
  values: ReadonlyArray<string>,
): StreamMasker => {
  const ordered = longestFirst(values);

  if (!Arr.isReadonlyArrayNonEmpty(ordered)) {
    return {
      push: (chunk) => chunk,
      flush: () => '',
    };
  }

  const maxLen = Arr.headNonEmpty(ordered).length;
  let buffer = '';

  const drain = (final: boolean): string => {
    const text = buffer;
    let out = '';
    // Where the run of text no secret matched began, copied out in one slice.
    let plain = 0;
    let i = 0;

    while (i < text.length) {
      if (!final && text.length - i < maxLen) {
        const tail = Str.slice(i)(text);

        // Hold back only when the remaining tail could still complete a longer
        // secret in the next chunk, so ordinary lines (e.g. "ready\n") flush
        // immediately without waiting for `maxLen` bytes.
        if (
          Arr.some(
            ordered,
            (secret) =>
              secret.length > tail.length && Str.startsWith(tail)(secret),
          )
        ) {
          break;
        }
      }

      const at = i;

      const matched = Arr.findFirst(ordered, (secret) =>
        Str.startsWith(secret, at)(text),
      );

      if (Option.isSome(matched)) {
        out += `${Str.slice(plain, i)(text)}${REDACTED}`;
        i += matched.value.length;
        plain = i;
      } else {
        i += 1;
      }
    }

    out += Str.slice(plain, i)(text);
    buffer = final ? '' : Str.slice(i)(text);

    return out;
  };

  return {
    push: (chunk) => {
      buffer += chunk;

      return drain(false);
    },
    flush: () => drain(true),
  };
};

/** Pipe a UTF-8 byte stream through {@link makeStreamMasker}. */
export const maskByteStream = <E, R>(
  stream: Stream.Stream<Uint8Array, E, R>,
  values: ReadonlyArray<string>,
): Stream.Stream<string, E, R> =>
  Stream.suspend(() => {
    const masker = makeStreamMasker(values);

    return stream.pipe(
      Stream.decodeText(),
      Stream.map((chunk) => masker.push(chunk)),
      Stream.concat(Stream.sync(() => masker.flush())),
      Stream.filter((chunk) => chunk.length > 0),
    );
  });
