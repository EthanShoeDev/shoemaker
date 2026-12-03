import * as Stream from "effect/Stream";

export const MIN_MASK_LENGTH = 8;
export const REDACTED = "<redacted>";

/**
 * Distinct loaded secret values eligible for masking (>= 8 chars), ordered
 * longest-first so a longer value always wins over a shorter prefix.
 */
export const maskableValues = (
  loaded: Readonly<Record<string, string>>,
): ReadonlyArray<string> => {
  const unique = new Set<string>();
  for (const value of Object.values(loaded)) {
    if (value.length >= MIN_MASK_LENGTH) unique.add(value);
  }
  return [...unique].sort((a, b) => b.length - a.length);
};

export interface StreamMasker {
  readonly push: (chunk: string) => string;
  readonly flush: () => string;
}

/**
 * Stateful streaming masker that keeps a carry-over tail of (maxLen - 1)
 * characters between chunks so values split across arbitrary writes are still
 * replaced with `<redacted>`.
 */
export const makeStreamMasker = (values: ReadonlyArray<string>): StreamMasker => {
  if (values.length === 0) {
    return {
      push: (chunk) => chunk,
      flush: () => "",
    };
  }
  const ordered = [...new Set(values)].sort((a, b) => b.length - a.length);
  const maxLen = ordered[0]!.length;
  let buffer = "";

  const drain = (final: boolean): string => {
    let out = "";
    let i = 0;
    while (i < buffer.length) {
      if (!final && buffer.length - i < maxLen) {
        const tail = buffer.slice(i);
        // Hold back only when the remaining tail could still complete a longer
        // secret in the next chunk, so ordinary lines (e.g. "ready\n") flush
        // immediately without waiting for `maxLen` bytes.
        if (ordered.some((secret) => secret.length > tail.length && secret.startsWith(tail))) {
          break;
        }
      }
      let matched: string | undefined;
      for (const secret of ordered) {
        if (buffer.startsWith(secret, i)) {
          matched = secret;
          break;
        }
      }
      if (matched !== undefined) {
        out += REDACTED;
        i += matched.length;
      } else {
        out += buffer[i]!;
        i += 1;
      }
    }
    buffer = final ? "" : buffer.slice(i);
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
