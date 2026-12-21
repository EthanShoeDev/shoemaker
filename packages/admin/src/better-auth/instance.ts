import { RuntimeContext } from 'alchemy/RuntimeContext';
import type { AuthContext } from 'better-auth';
import { Effect, flow, Option, Schema, Scope } from 'effect';

import { AdminSetupError } from '../core/errors.ts';
import { decodeRecord } from '../core/records.ts';
import { isGuardedAdapter } from './guard.ts';
import { UnsafeAuthOptions } from './plugin.ts';
import type { AdminPluginBrand } from './plugin.ts';
import { storeCallOr } from './store.ts';

const isUnsafeAuthOptions = Schema.is(UnsafeAuthOptions);

export interface SessionQuery {
  model: 'session';
  where: Array<{
    field: string;
    value: string | Date | null;
    operator?: 'eq' | 'gt' | 'ne';
  }>;
}

// The parts of a Better Auth instance this package uses, so projects with any
// other plugins and options fit. Each method is typed by what is sent and the
// least of what comes back that this package reads, which it still decodes.
export interface AnyAuth {
  readonly handler: (request: Request) => Promise<Response>;
  readonly api: {
    readonly getSession: (input: {
      headers: Headers;
      query: { disableCookieCache: boolean; disableRefresh: boolean };
    }) => Promise<{
      session: { token: string; impersonatedBy?: string | null | undefined };
      user: object;
    } | null>;
    // Trusted when it is handed no headers.
    readonly createUser: (input: {
      body: {
        email: string;
        name: string;
        data: { emailVerified: boolean; role: ReadonlyArray<string> };
      };
    }) => Promise<{ user: { id: string } }>;
    readonly requestPasswordReset: (input: {
      body: { email: string; redirectTo: string };
    }) => Promise<object>;
    readonly impersonateUser: (input: {
      body: { userId: string };
      headers: Headers;
      returnHeaders: true;
    }) => Promise<{
      headers: Headers;
      response: { session: { token: string } };
    }>;
  };
  readonly options: {
    readonly basePath?: string | undefined;
    readonly plugins?: ReadonlyArray<{ readonly id: string }> | undefined;
    readonly emailAndPassword?: object | undefined;
  };
  readonly $context: Promise<
    Pick<
      AuthContext,
      'baseURL' | 'internalAdapter' | 'isTrustedOrigin' | 'secondaryStorage'
    > & {
      readonly options: object;

      // Better Auth's own type depends on every option of the instance.
      readonly adapter: {
        readonly findOne: (query: SessionQuery) => Promise<object | null>;
        // An account row as it was read: its id and the project's columns.
        readonly create: (query: {
          model: 'account';
          data: { readonly id: string };
          forceAllowId: true;
        }) => Promise<object>;
        readonly findMany: (
          query: SessionQuery & { limit: number; offset?: number },
        ) => Promise<ReadonlyArray<object>>;
      };
    }
  >;
}

// A project's instance, as `BetterAuth(...)` of `@alchemy.run/better-auth`
// returns it.
export interface AuthInstance<A extends AnyAuth> {
  readonly auth: Effect.Effect<A, never, RuntimeContext>;
}

// Fails typecheck for an instance without `adminPlugin`.
export type HasAdminPlugin<A extends AnyAuth> = [
  Extract<NonNullable<A['options']['plugins']>[number], AdminPluginBrand>,
] extends [never]
  ? {
      readonly 'install adminPlugin() of shoemaker-admin/better-auth': never;
    }
  : unknown;

// Alchemy builds one Better Auth instance per execution, on its scope, and
// only then can its options be read, so what types cannot rule out is refused
// as it starts.
export const openAuth = Effect.fnUntraced(function* (
  instance: AuthInstance<AnyAuth>,
) {
  const scope = yield* Effect.serviceOption(Scope.Scope);

  if (Option.isNone(scope)) {
    return yield* AdminSetupError.make({
      message:
        'Better Auth needs the scope of the request it serves, and there is none.',
    });
  }

  const auth = yield* instance.auth;

  // adminPlugin() refuses unsafe options as Better Auth starts, with a
  // message of its own that the response may carry.
  const context = yield* storeCallOr(
    'start',
    () => auth.$context,
    (cause) =>
      isUnsafeAuthOptions(cause)
        ? Option.some(AdminSetupError.make({ message: cause.message }))
        : Option.none(),
  );

  if (!isGuardedAdapter(context.adapter)) {
    return yield* AdminSetupError.make({
      message:
        'Better Auth needs adminPlugin() of shoemaker-admin/better-auth.',
    });
  }

  const secondary = context.secondaryStorage !== undefined;

  return { auth, context, secondary };
  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- an empty layer that only satisfies Alchemy's type
}, Effect.provide(RuntimeContext.phantom));

export const toWebHeaders = (headers: Readonly<Record<string, string>>) =>
  new Headers({ ...headers });

const StoredUser = Schema.Struct({
  id: Schema.String,
  email: Schema.String,
  name: Schema.String,
  role: Schema.String.pipe(Schema.NullishOr, Schema.optional),
  banned: Schema.Boolean.pipe(Schema.NullishOr, Schema.optional),
  banReason: Schema.String.pipe(Schema.NullishOr, Schema.optional),
  banExpires: Schema.Date.pipe(Schema.NullishOr, Schema.optional),
  createdAt: Schema.Date,
});

export type StoredUser = typeof StoredUser.Type;

const StoredUsers = Schema.Array(StoredUser);

export const toStoredUser = decodeRecord(StoredUser, 'a Better Auth user');

const HasId = Schema.Struct({ id: Schema.String });

// All that a cached user may be trusted for: its dates have become strings.
export const toUserId = flow(
  decodeRecord(HasId, 'a cached Better Auth user'),
  Effect.map(({ id }) => id),
);

export const toStoredUsers = decodeRecord(StoredUsers, 'Better Auth users');
