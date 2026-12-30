import { Context, Effect, Layer, Schema } from 'effect';
import { HttpRouter, HttpServerRequest, HttpStatus } from 'effect/http';
import { HttpApiError } from 'effect/http-api';

import { AdminAuth } from '../contract/admin-auth.ts';
import { Audited, ReadOnly, RequiredPermissions } from '../core/annotations.ts';
import { AccountStoreFailed, MalformedRecord } from '../core/errors.ts';
import { AdminAccess } from './admin-access.ts';

const isAccountStoreFailed = Schema.is(AccountStoreFailed);
const isMalformedRecord = Schema.is(MalformedRecord);

// Only an endpoint's own annotations count: a permission inherited from its
// group or API is too easy to add an endpoint under by accident.
export const AdminAuthLive = Layer.effect(
  AdminAuth,
  Effect.gen(function* () {
    const access = yield* AdminAccess;

    return AdminAuth.of((httpEffect, { endpoint }) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { params } = yield* HttpRouter.RouteContext;

        return yield* access.run(
          {
            headers: request.headers,
            unsafeMethod: request.method !== 'GET' && request.method !== 'HEAD',
            permissions: Context.get(endpoint.annotations, RequiredPermissions),
            audited: Context.get(endpoint.annotations, Audited),
            readOnly: Context.get(endpoint.annotations, ReadOnly),
            targetId: params.id,
          },
          httpEffect,
          // The builder answers some bad requests with a response, not an
          // error, and a raw handler may too.
          (response) => response.status < HttpStatus.fromLiteral('BadRequest'),
          // The handler finished, and what it returned could not be sent; or
          // the accounts' store failed partway, or answered what could not be
          // read once it may have acted.
          (error) =>
            (HttpApiError.HttpApiSchemaError.is(error) &&
              (error.kind === 'Body' || error.kind === 'ResponseHeaders')) ||
            isAccountStoreFailed(error) ||
            isMalformedRecord(error),
        );
      }),
    );
  }),
);
