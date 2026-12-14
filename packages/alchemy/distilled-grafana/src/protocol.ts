import type { ErrorOf } from '@distilled.cloud/core/protocol';
import {
  restProtocol,
  unknownErrorProps,
} from '@distilled.cloud/core/protocol-rest';
import * as Effect from 'effect/Effect';
import type * as HttpClient from 'effect/http/HttpClient';
import * as Predicate from 'effect/Predicate';
import * as Redacted from 'effect/Redacted';

import { Credentials } from './credentials.ts';
import {
  GrafanaParseError,
  type GrafanaServiceError,
  UnknownGrafanaError,
} from './errors.ts';

export type GrafanaOpError =
  | GrafanaServiceError
  | ErrorOf<typeof GrafanaProtocol>;

export type GrafanaOpContext = Credentials | HttpClient.HttpClient;

/**
 * Bearer-authenticated JSON at the instance origin: the generated paths carry
 * `/apis/<group>/<version>/namespaces/<namespace>` themselves.
 */
export const GrafanaProtocol = restProtocol({
  credentials: Effect.flatten(Credentials),
  baseUrl: (credentials) => credentials.apiBaseUrl,
  headers: (credentials) => ({
    Authorization: `Bearer ${Redacted.value(credentials.token)}`,
    Accept: 'application/json',
  }),
  // Failures are Kubernetes `Status` objects, whose `reason` (`NotFound`,
  // `AlreadyExists`, `Conflict`) is the machine-readable code.
  errorEnvelope: (body) => ({
    ...(Predicate.hasProperty(body, 'reason') && Predicate.isString(body.reason)
      ? { code: body.reason }
      : {}),
    ...(Predicate.hasProperty(body, 'message') &&
    Predicate.isString(body.message)
      ? { message: body.message }
      : {}),
  }),
  unknownError: (info) => new UnknownGrafanaError(unknownErrorProps(info)),
  parseError: ({ body, cause }) => new GrafanaParseError({ body, cause }),
});
