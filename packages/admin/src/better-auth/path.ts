import { Array, Option, pipe, Result, String } from 'effect';

const MAX_DECODINGS = 8;

// One round of percent-decoding. What does not decode stays as it is.
const decodeOnce = (path: string) =>
  // oxlint-disable-next-line effecttsgo/prefer-effect-string -- each match needs decoding, which globalThis.String.replaceAll cannot do
  path.replaceAll(/(?:%[0-9a-f]{2})+/giu, (escaped) =>
    Result.getOrElse(
      Result.try(() => decodeURIComponent(escaped)),
      () => escaped,
    ),
  );

const decode = (path: string) => {
  let current = path;

  for (let round = 0; round < MAX_DECODINGS; round += 1) {
    const next = decodeOnce(current);

    if (next === current) return Option.some(current);
    current = next;
  }

  return Option.none();
};

// The plainest spelling of a path: decoded, its dot segments resolved, its
// slashes collapsed, without matrix parameters, control characters or a
// trailing slash, and in lower case. None for a path encoded too many times to
// be meant.
export const plainPath = (path: string) =>
  Option.map(decode(path), (decoded) => {
    const kept: Array<string> = [];

    const segments = String.split(
      pipe(
        decoded,
        String.replaceAll('\\', '/'),
        String.replaceAll(/[\p{Cc}\s]/gu, ''),
      ),
      '/',
    );

    for (const raw of segments) {
      const segment = String.replace(/;.*$/u, '')(raw);

      if (segment === '..') kept.pop();
      else if (segment !== '' && segment !== '.') kept.push(segment);
    }

    return `/${String.toLowerCase(Array.join(kept, '/'))}`;
  });

const isUnder = (path: string, parent: string) =>
  path === parent || String.startsWith(`${parent}/`)(path);

const adminPaths = (bases: ReadonlyArray<string>) =>
  Array.map(bases, (base) => `${String.replace(/\/+$/u, '')(base)}/admin`);

export const isAdminPath = (pathname: string, bases: ReadonlyArray<string>) =>
  Option.match(plainPath(pathname), {
    // Nothing honest is spelled like that.
    onNone: () => true,
    onSome: (plain) =>
      Array.some(adminPaths(bases), (admin) =>
        isUnder(plain, String.toLowerCase(admin)),
      ),
  });

// The one admin route left open, in its one spelling.
export const isStop = (
  method: string,
  pathname: string,
  bases: ReadonlyArray<string>,
) =>
  method === 'POST' &&
  Array.some(
    adminPaths(bases),
    (admin) => pathname === `${admin}/stop-impersonating`,
  );
