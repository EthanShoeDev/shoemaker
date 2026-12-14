import * as Category from '@distilled.cloud/core/category';
import { API_ERRORS, UnknownErrorFields } from '@distilled.cloud/core/errors';
import * as Schema from '@distilled.cloud/core/schema-lite-typed';

export {
  API_ERRORS,
  BadGateway,
  BadRequest,
  ConfigError,
  Conflict,
  DEFAULT_ERRORS,
  Forbidden,
  GatewayTimeout,
  HTTP_STATUS_MAP,
  InternalServerError,
  Locked,
  NotFound,
  ServiceUnavailable,
  TooManyRequests,
  Unauthorized,
  UnprocessableEntity,
  type DefaultErrors,
} from '@distilled.cloud/core/errors';

/** A failure no status class or typed error matched. */
export class UnknownGrafanaError extends Schema.TaggedError<UnknownGrafanaError>()(
  'UnknownGrafanaError',
  UnknownErrorFields,
) {}

/** A 2xx body that didn't decode. */
export class GrafanaParseError extends Schema.TaggedError<GrafanaParseError>()(
  'GrafanaParseError',
  { body: Schema.Unknown, cause: Schema.Unknown },
).pipe(Category.withParseError) {}

/** What any operation can fail with: every generated operation lists `API_ERRORS`. */
export type GrafanaServiceError = InstanceType<(typeof API_ERRORS)[number]>;
