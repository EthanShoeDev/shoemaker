import type { ErrorOf } from '@distilled.cloud/core/protocol';
import {
  restProtocol,
  unknownErrorProps,
} from '@distilled.cloud/core/protocol-rest';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import type * as HttpClient from 'effect/http/HttpClient';
import * as Predicate from 'effect/Predicate';
import * as Redacted from 'effect/Redacted';

import { Credentials } from './credentials.ts';
import {
  Conflict,
  GrafanaParseError,
  NotFound,
  type GrafanaServiceError,
  ServiceAccountCreateRejected,
  UnknownGrafanaError,
} from './errors.ts';

export type GrafanaOpError =
  | GrafanaServiceError
  | ErrorOf<typeof GrafanaProtocol>;

export type GrafanaOpContext = Credentials | HttpClient.HttpClient;

// Grafana 13.4's data source API (`<plugin>.datasource.grafana.app/v0alpha1`)
// passes its store's errors through as a 500 with no `reason`. These are the
// messages of the ones a caller acts on; the test pins them, so a Grafana
// that changes them, or answers with a real 404 or 409, fails it.
const NOT_FOUND = [/^data source not found$/u];
const CONFLICT = [/^trying to update old version of datasource$/u];

const SERVICE_ACCOUNT_CREATE =
  /^strconv\.ParseInt: parsing "service-account:\d+": invalid syntax$/u;

/** The fields of a Kubernetes `Status` the error envelope carries. */
interface StatusEnvelope {
  code?: string;
  message?: string;
}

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
  errorEnvelope: (body) => {
    const envelope: StatusEnvelope = {};

    if (
      Predicate.hasProperty(body, 'reason') &&
      Predicate.isString(body.reason)
    ) {
      envelope.code = body.reason;
    }

    if (
      Predicate.hasProperty(body, 'message') &&
      Predicate.isString(body.message)
    ) {
      envelope.message = body.message;
    }

    return envelope;
  },
  classifyError: ({ status, message }) => {
    if (status !== 500) return undefined;

    if (Arr.some(NOT_FOUND, (pattern) => pattern.test(message))) {
      return new NotFound({ message });
    }

    if (Arr.some(CONFLICT, (pattern) => pattern.test(message))) {
      return new Conflict({ message });
    }

    if (SERVICE_ACCOUNT_CREATE.test(message)) {
      return new ServiceAccountCreateRejected({ message });
    }

    return undefined;
  },
  unknownError: (info) => new UnknownGrafanaError(unknownErrorProps(info)),
  parseError: ({ body, cause }) => new GrafanaParseError({ body, cause }),
});
