import { isAPIErrorLike } from '@alchemy.run/better-auth';
import {
  Array,
  DateTime,
  Effect,
  Layer,
  Option,
  Predicate,
  Schema,
  Stream,
  String,
  Tuple,
} from 'effect';
import { Cookies, HttpStatus } from 'effect/http';

import {
  AccountStoreFailed,
  EmailTaken,
  Forbidden,
  UserNotFound,
} from '../core/errors.ts';
import { isBanActive, UserDirectory } from '../core/ports.ts';
import { decodeRecord } from '../core/records.ts';
import { parseRoles } from '../core/roles.ts';
import {
  type AnyAuth,
  type AuthInstance,
  type HasAdminPlugin,
  openAuth,
  type StoredUser,
  toStoredUser,
  toStoredUsers,
  toWebHeaders,
} from './instance.ts';
import { toBan } from './sessions.ts';
import { storeCall } from './store.ts';

const SCAN_PAGE = 500;

// D1 binds at most 100 parameters.
const SESSION_BATCH = 50;

type Context = Awaited<AnyAuth['$context']>;

type Where = NonNullable<
  Parameters<Context['internalAdapter']['listUsers']>[3]
>;

const newestFirst = { field: 'createdAt', direction: 'desc' } as const;

const toAdminUser = Effect.fnUntraced(function* (user: StoredUser) {
  const ban = toBan(user);
  const now = yield* DateTime.now;
  const banned = isBanActive(ban, now);

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roles: parseRoles(user.role),
    banned,
    banReason: banned ? (ban?.reason ?? null) : null,
    createdAt: DateTime.fromDateUnsafe(user.createdAt),
  };
});

const fetchUsers = (
  context: Context,
  options: {
    readonly limit: number;
    readonly offset: number;
    readonly where: Where;
  },
) =>
  storeCall('list users', () =>
    context.internalAdapter.listUsers(
      options.limit,
      options.offset,
      newestFirst,
      [...options.where],
    ),
  ).pipe(Effect.flatMap(toStoredUsers));

// LIKE reads these as wildcards or escapes, and Better Auth escapes none.
const WILDCARDS = /[%_\\]/u;

const containing = (segments: ReadonlyArray<string>): Where =>
  Array.map(segments, (value) => ({
    field: 'email',
    operator: 'contains' as const,
    value,
    mode: 'insensitive' as const,
  }));

// Every user whose email really contains the term. The database narrows by the
// parts that hold no wildcard.
const scan = (context: Context, term: string) => {
  const where = containing(
    Array.filter(String.split(term, WILDCARDS), String.isNonEmpty),
  );

  // Pages until a short one.
  return Stream.paginate(0, (offset) =>
    fetchUsers(context, { limit: SCAN_PAGE, offset, where }).pipe(
      Effect.map((page) =>
        Tuple.make(
          Array.filter(page, (user) =>
            String.includes(term)(String.toLowerCase(user.email)),
          ),
          page.length === SCAN_PAGE
            ? Option.some(offset + SCAN_PAGE)
            : Option.none(),
        ),
      ),
    ),
  ).pipe(Stream.runCollect);
};

const list = Effect.fn('UserDirectory.list')(function* (
  instance: AuthInstance<AnyAuth>,
  options: {
    readonly search?: string | undefined;
    readonly limit: number;
    readonly offset: number;
  },
) {
  const { context } = yield* openAuth(instance);
  const term = String.toLowerCase(options.search ?? '');

  if (WILDCARDS.test(term)) {
    const found = yield* scan(context, term);
    const page = Array.take(Array.drop(found, options.offset), options.limit);

    return {
      items: yield* Effect.forEach(page, toAdminUser, { concurrency: 1 }),
      total: found.length,
    };
  }

  const where = term === '' ? [] : containing([term]);

  const [rows, total] = yield* Effect.all(
    [
      fetchUsers(context, {
        limit: options.limit,
        offset: options.offset,
        where,
      }),
      storeCall('count users', () =>
        context.internalAdapter.countTotalUsers([...where]),
      ),
    ],
    { concurrency: 2 },
  );

  return {
    items: yield* Effect.forEach(rows, toAdminUser, { concurrency: 1 }),
    total,
  };
});

export const findUser = Effect.fnUntraced(function* (
  context: Context,
  id: string,
) {
  const row = yield* storeCall('find the user', () =>
    context.internalAdapter.findUserById(id),
  );

  if (row === null) return yield* UserNotFound.make({ id });

  return yield* toStoredUser(row);
});

const get = Effect.fn('UserDirectory.get')(function* (
  instance: AuthInstance<AnyAuth>,
  id: string,
) {
  const { context } = yield* openAuth(instance);
  const user = yield* findUser(context, id);

  return yield* toAdminUser(user);
});

// Null is a database hook of the project that refused the update, which no
// admin asked for.
const updateUser = Effect.fnUntraced(function* (
  context: Context,
  id: string,
  data: Parameters<Context['internalAdapter']['updateUser']>[1],
) {
  const updated = yield* storeCall('update the user', () =>
    context.internalAdapter.updateUser(id, data),
  );

  // Deleted since it was found, or a hook of the project refused.
  if (Predicate.isNullish(updated)) {
    return yield* AccountStoreFailed.make({
      message: `Better Auth did not update user ${id}.`,
    });
  }
});

const SessionTokens = Schema.Array(
  Schema.Struct({
    token: Schema.String,
    impersonatedBy: Schema.String.pipe(Schema.NullishOr, Schema.optional),
  }),
);

// Whose sessions: theirs, those somebody started as them, or those they
// started as somebody.
type Owned =
  | { readonly of: string }
  | { readonly as: string }
  | { readonly by: string };

const whereOwned = (owned: Owned) => {
  if ('by' in owned) return [{ field: 'impersonatedBy', value: owned.by }];

  return 'of' in owned
    ? [{ field: 'userId', value: owned.of }]
    : [
        { field: 'userId', value: owned.as },
        { field: 'impersonatedBy', operator: 'ne' as const, value: null },
      ];
};

// Those a request could still use. A project may keep ended ones as rows.
const liveSessions = Effect.fnUntraced(function* (
  context: Context,
  owned: Owned,
) {
  const now = yield* DateTime.now;

  const page = (offset: number) =>
    storeCall('list sessions', () =>
      context.adapter.findMany({
        model: 'session',
        where: [
          ...whereOwned(owned),
          {
            field: 'expiresAt',
            operator: 'gt',
            value: DateTime.toDateUtc(now),
          },
        ],
        limit: SESSION_BATCH,
        offset,
      }),
    ).pipe(
      Effect.flatMap(decodeRecord(SessionTokens, 'Better Auth sessions')),
      Effect.map((rows) => {
        const tokens = Array.map(
          Array.filter(
            rows,
            (row) => !('as' in owned) || Predicate.isString(row.impersonatedBy),
          ),
          (row) => row.token,
        );

        const done = tokens.length > 0 || rows.length < SESSION_BATCH;

        return Tuple.make(
          [tokens],
          done ? Option.none() : Option.some(offset + SESSION_BATCH),
        );
      }),
    );

  // Not every adapter tells a missing impersonator from none, so a page of
  // ordinary sessions may come before the impersonations. The first page that
  // holds a live one, or the last page, answers.
  const last = yield* Stream.runLast(Stream.paginate(0, page));

  return Option.getOrElse(last, () => []);
});

// Every batch must end something, so this ends too, also where a hook of the
// project refuses.
const endSessions = Effect.fnUntraced(function* (
  context: Context,
  owned: Owned,
) {
  const tried = new Set<string>();
  let tokens = yield* liveSessions(context, owned);

  yield* Effect.whileLoop({
    while: () => Array.isReadonlyArrayNonEmpty(tokens),
    body: () =>
      Effect.gen(function* () {
        const batch = tokens;

        if (Array.every(batch, (token) => tried.has(token))) {
          return yield* AccountStoreFailed.make({
            message: 'Better Auth does not end these sessions.',
          });
        }

        for (const token of batch) tried.add(token);
        yield* storeCall('end sessions', () =>
          context.internalAdapter.deleteSessions([...batch]),
        );

        return yield* liveSessions(context, owned);
      }),
    step: (next) => {
      tokens = next;
    },
  });
});

// Better Auth leaves those they started running, as somebody else.
const endAllSessions = Effect.fnUntraced(function* (
  context: Context,
  id: string,
) {
  yield* endSessions(context, { by: id });
  // Those that began since, or that a hook of the project kept.
  yield* endSessions(context, { of: id });
});

const ban = Effect.fn('UserDirectory.ban')(function* (
  instance: AuthInstance<AnyAuth>,
  id: string,
  reason: string | null,
) {
  const { context } = yield* openAuth(instance);
  yield* findUser(context, id);
  // Marked first: no session can start while the old ones are being ended.
  yield* updateUser(context, id, {
    banned: true,
    banReason: reason,
    banExpires: null,
  });
  yield* storeCall("end the user's sessions", () =>
    context.internalAdapter.deleteUserSessions(id),
  );
  yield* endAllSessions(context, id);
}, Effect.uninterruptible);

const unban = Effect.fn('UserDirectory.unban')(function* (
  instance: AuthInstance<AnyAuth>,
  id: string,
) {
  const { context } = yield* openAuth(instance);
  yield* findUser(context, id);
  yield* updateUser(context, id, {
    banned: false,
    banReason: null,
    banExpires: null,
  });
});

const setRoles = Effect.fn('UserDirectory.setRoles')(function* (
  instance: AuthInstance<AnyAuth>,
  id: string,
  roles: ReadonlyArray<string>,
) {
  const { context } = yield* openAuth(instance);
  yield* findUser(context, id);
  yield* updateUser(context, id, { role: Array.join(roles, ',') });
  yield* endSessions(context, { as: id });
  yield* endSessions(context, { by: id });
}, Effect.uninterruptible);

class CreationFailed extends Schema.TaggedError<
  CreationFailed,
  { readonly brand: unique symbol }
>()('shoemaker-admin/better-auth/directory/CreationFailed', {
  cause: Schema.Defect(),
}) {}

const findByEmail = Effect.fnUntraced(function* (
  context: Context,
  email: string,
) {
  return yield* storeCall('find the user by email', () =>
    context.internalAdapter.findUserByEmail(email),
  );
});

// How the databases say a value is already there.
const DUPLICATE = /unique|duplicate/iu;

// A rejection from the database driver, and the errors it nests as causes.
const saysDuplicate = (error: Error): boolean =>
  DUPLICATE.test(error.message) ||
  (Predicate.isError(error.cause) && saysDuplicate(error.cause));

// Another request may have taken the email since it was looked for.
const creationRefusal = (context: Context, email: string) =>
  Effect.fnUntraced(function* ({ cause }: CreationFailed) {
    const taken = yield* findByEmail(context, email);

    if (
      isAPIErrorLike(cause) &&
      cause.statusCode < HttpStatus.fromLiteral('InternalServerError')
    ) {
      return yield* taken === null
        ? Forbidden.make({
            message: cause.body?.message ?? 'Better Auth refused the account.',
          })
        : EmailTaken.make({ email });
    }

    if (taken !== null && Predicate.isError(cause) && saysDuplicate(cause)) {
      return yield* EmailTaken.make({ email });
    }

    // The response says only that it failed; the log keeps why.
    yield* Effect.logError('admin.account_create_failed', cause);

    return yield* AccountStoreFailed.make({
      message: 'Better Auth could not create the account.',
    });
  });

const Created = Schema.Struct({ user: Schema.Struct({ id: Schema.String }) });

const create = Effect.fn('UserDirectory.create')(function* (
  instance: AuthInstance<AnyAuth>,
  account: {
    readonly email: string;
    readonly name: string;
    readonly roles: ReadonlyArray<string>;
  },
) {
  const { auth, context } = yield* openAuth(instance);
  const { email, name, roles } = account;

  if ((yield* findByEmail(context, email)) !== null) {
    return yield* EmailTaken.make({ email });
  }

  // Better Auth's endpoint and not its adapter, so the project's rules on who
  // may have an account still hold. It creates no password.
  const result = yield* Effect.tryPromise({
    try: () =>
      auth.api.createUser({
        body: { email, name, data: { emailVerified: true, role: roles } },
      }),
    catch: (cause) => CreationFailed.make({ cause }),
  }).pipe(Effect.catch(creationRefusal(context, email)));

  const { user } = yield* decodeRecord(
    Created,
    'the user Better Auth created',
  )(result);

  const stored = yield* findUser(context, user.id).pipe(
    Effect.catchTag('shoemaker-admin/core/errors/UserNotFound', () =>
      Effect.fail(
        AccountStoreFailed.make({
          message: `Better Auth created user ${user.id} and does not find it.`,
        }),
      ),
    ),
  );

  return yield* toAdminUser(stored);
});

const Accounts = Schema.Array(
  Schema.StructWithRest(Schema.Struct({ id: Schema.String }), [
    Schema.Record(Schema.String, Schema.Unknown),
  ]),
);

const accountsOf = (context: Context, id: string) =>
  storeCall("read the user's accounts", () =>
    context.internalAdapter.findAccounts(id),
  ).pipe(Effect.flatMap(decodeRecord(Accounts, 'Better Auth accounts')));

// Better Auth deletes what a user signs in with before the user, whom a hook
// of the project or a foreign key may then keep. D1 has no transaction to undo
// that, so it is put back.
const restoreAccounts = Effect.fnUntraced(function* (
  context: Context,
  id: string,
  before: typeof Accounts.Type,
) {
  const left = yield* accountsOf(context, id);

  const lost = Array.filter(
    before,
    (account) => !Array.some(left, (kept) => kept.id === account.id),
  );

  yield* Effect.forEach(
    lost,
    (account) =>
      storeCall('restore an account', () =>
        context.adapter.create({
          model: 'account',
          data: { ...account },
          forceAllowId: true,
        }),
      ),
    { concurrency: 1, discard: true },
  );
});

const remove = Effect.fn('UserDirectory.delete')(function* (
  instance: AuthInstance<AnyAuth>,
  id: string,
) {
  const { context } = yield* openAuth(instance);
  yield* findUser(context, id);
  const accounts = yield* accountsOf(context, id);
  yield* storeCall("end the user's sessions", () =>
    context.internalAdapter.deleteUserSessions(id),
  );

  const deletion = yield* Effect.exit(
    storeCall('delete the user', () => context.internalAdapter.deleteUser(id)),
  );

  const left = yield* storeCall('find the user', () =>
    context.internalAdapter.findUserById(id),
  );

  if (left !== null) {
    yield* restoreAccounts(context, id, accounts);
    yield* deletion;

    return yield* AccountStoreFailed.make({
      message: `Better Auth did not delete user ${id}.`,
    });
  }

  // Last: without the account they can start no more.
  yield* endAllSessions(context, id);
  // A hook of the project may have failed after the user was gone.
  yield* deletion;
}, Effect.uninterruptible);

const WithHeaders = Schema.Struct({
  headers: Schema.instanceOf(Headers),
  response: Schema.Struct({
    session: Schema.Struct({ token: Schema.String }),
  }),
});

class ImpersonationFailed extends Schema.TaggedError<
  ImpersonationFailed,
  { readonly brand: unique symbol }
>()('shoemaker-admin/better-auth/directory/ImpersonationFailed', {
  cause: Schema.Defect(),
}) {}

const refusal = (id: string) =>
  Effect.fnUntraced(function* ({ cause }: ImpersonationFailed) {
    if (
      !isAPIErrorLike(cause) ||
      cause.statusCode >= HttpStatus.fromLiteral('InternalServerError')
    ) {
      // The response says only that it failed; the log keeps why.
      yield* Effect.logError('admin.impersonation_start_failed', cause);

      return yield* AccountStoreFailed.make({
        message: 'Better Auth could not start the impersonation.',
      });
    }

    return yield* cause.statusCode === HttpStatus.fromLiteral('NotFound')
      ? UserNotFound.make({ id })
      : Forbidden.make({
          message:
            cause.body?.message ?? 'Better Auth refused the impersonation.',
        });
  });

const impersonate = Effect.fn('UserDirectory.impersonate')(function* (
  instance: AuthInstance<AnyAuth>,
  id: string,
  headers: Headers,
) {
  const { auth, context } = yield* openAuth(instance);

  const result = yield* Effect.tryPromise({
    try: () =>
      auth.api.impersonateUser({
        body: { userId: id },
        headers,
        returnHeaders: true,
      }),
    catch: (cause) => ImpersonationFailed.make({ cause }),
  }).pipe(Effect.catch(refusal(id)));

  const { headers: sent, response } = yield* decodeRecord(
    WithHeaders,
    'the impersonation Better Auth started',
  )(result);

  const { token } = response.session;

  return {
    // Better Auth deletes the session cookie and sets it again. Of two with one
    // name the last is kept.
    cookies: Cookies.fromSetCookie(sent.getSetCookie()),
    undo: storeCall('end the impersonation', () =>
      context.internalAdapter.deleteSession(token),
    ),
  };
});

export const directoryLayer = <A extends AnyAuth>(
  instance: AuthInstance<A> & HasAdminPlugin<A>,
) =>
  Layer.succeed(UserDirectory, {
    list: (options) => list(instance, options),
    get: (id) => get(instance, id),
    ban: (id, reason) => ban(instance, id, reason),
    unban: (id) => unban(instance, id),
    setRoles: (id, roles) => setRoles(instance, id, roles),
    create: (account) => create(instance, account),
    delete: (id) => remove(instance, id),
    impersonate: ({ id, headers }) =>
      impersonate(instance, id, toWebHeaders(headers)),
  });
