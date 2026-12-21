import { Array, Effect, Result, Schema, String } from 'effect';
import { SqlClient } from 'effect/sql';

import { decodeRecord } from '../core/records.ts';
import { parseRoles } from '../core/roles.ts';

const ADMIN = 'admin';

// D1 takes at most 100 parameters.
const EMAILS_PER_QUERY = 50;

// A role read and written back, against another write in between.
const MAX_ATTEMPTS = 5;

export class AdminNotSignedUp extends Schema.TaggedError<
  AdminNotSignedUp,
  { readonly brand: unique symbol }
>()('shoemaker-admin/sql/promote-admins/AdminNotSignedUp', {
  emails: Schema.Array(Schema.String),
}) {
  override get message() {
    return `No account for ${Array.join(this.emails, ', ')}: sign up once, then deploy again.`;
  }
}

export class AdminRoleContended extends Schema.TaggedError<
  AdminRoleContended,
  { readonly brand: unique symbol }
>()('shoemaker-admin/sql/promote-admins/AdminRoleContended', {
  email: Schema.String,
}) {
  override get message() {
    return `The roles of ${this.email} kept changing while admin was being granted: deploy again.`;
  }
}

const Accounts = Schema.Array(
  Schema.Struct({
    email: Schema.String,
    role: Schema.NullOr(Schema.String),
  }),
);

// `ADMIN_EMAILS`, separated by commas or whitespace. Sorted and without
// repeats, so the same people always give the same list.
export const parseAdminEmails = (value: string) =>
  normalizeEmails(String.split(value, /[\s,]+/u));

export const normalizeEmails = (emails: ReadonlyArray<string>) =>
  Array.sort(
    Array.dedupe(
      Array.filter(
        Array.map(emails, (email) => String.toLowerCase(String.trim(email))),
        String.isNonEmpty,
      ),
    ),
    String.Order,
  );

// Gives the admin role to every listed account, beside its other roles, then
// fails if a listed email has none. Returns the emails that hold it now.
export const promoteAdmins = Effect.fn('promoteAdmins')(function* (
  emails: ReadonlyArray<string>,
) {
  const wanted = normalizeEmails(emails);

  if (!Array.isReadonlyArrayNonEmpty(wanted)) return [];
  const sql = yield* SqlClient.SqlClient;

  const find = (list: ReadonlyArray<string>) =>
    sql`SELECT email, role FROM ${sql('user')}
      WHERE LOWER(email) IN ${sql.in(list)}`.pipe(
      Effect.flatMap(decodeRecord(Accounts, 'Better Auth users')),
    );

  const grant = Effect.fnUntraced(function* (account: {
    readonly email: string;
    readonly role: string | null;
  }) {
    const roles = parseRoles(account.role);

    if (Array.contains(roles, ADMIN)) return true;

    const unchanged =
      account.role === null ? sql`role IS NULL` : sql`role = ${account.role}`;

    const updated = yield* sql`UPDATE ${sql('user')}
      SET role = ${Array.join(Array.append(roles, ADMIN), ',')}
      WHERE email = ${account.email} AND ${unchanged}
      RETURNING email`;

    return updated.length > 0;
  });

  const attempt = Effect.fnUntraced(function* (email: string) {
    const accounts = yield* find([email]);

    // Deleted since it was first read.
    if (!Array.isReadonlyArrayNonEmpty(accounts)) return 'gone' as const;
    const granted = yield* Effect.forEach(accounts, grant, { concurrency: 1 });

    return Array.every(granted, (done) => done)
      ? ('granted' as const)
      : ('contended' as const);
  });

  // The rest of MAX_ATTEMPTS after the first grant, each once the last was
  // contended.
  const retry = Effect.fnUntraced(function* (email: string) {
    const outcome = yield* Effect.repeat(attempt(email), {
      until: (tried) => tried !== 'contended',
      times: MAX_ATTEMPTS - 2,
    });

    if (outcome !== 'contended') return outcome;

    return yield* AdminRoleContended.make({ email });
  });

  const pages = yield* Effect.forEach(
    Array.chunksOf(wanted, EMAILS_PER_QUERY),
    find,
    { concurrency: 1 },
  );

  const accounts = Array.flatten(pages);

  const contended = yield* Effect.filter(
    accounts,
    (account) => Effect.map(grant(account), (done) => !done),
    { concurrency: 1 },
  );

  const retried = yield* Effect.forEach(
    contended,
    (account) => {
      const email = String.toLowerCase(account.email);

      return Effect.map(retry(email), (outcome) => ({ email, outcome }));
    },
    { concurrency: 1 },
  );

  const gone = Array.filterMap(retried, ({ email, outcome }) =>
    outcome === 'gone' ? Result.succeed(email) : Result.failVoid,
  );

  const found = Array.difference(
    Array.dedupe(
      Array.map(accounts, (account) => String.toLowerCase(account.email)),
    ),
    gone,
  );

  const missing = Array.difference(wanted, found);

  if (Array.isReadonlyArrayNonEmpty(missing)) {
    return yield* AdminNotSignedUp.make({ emails: missing });
  }

  return found;
});
