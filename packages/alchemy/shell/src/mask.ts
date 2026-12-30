import * as Arr from 'effect/Array';
import * as Record from 'effect/Record';

export const MIN_MASK_LENGTH = 8;

/** Distinct loaded secret values eligible for masking (>= 8 chars). */
export const maskableValues = (
  loaded: Readonly<Record<string, string>>,
): ReadonlyArray<string> =>
  Arr.dedupe(
    Arr.filter(
      Record.values(loaded),
      (value) => value.length >= MIN_MASK_LENGTH,
    ),
  );
