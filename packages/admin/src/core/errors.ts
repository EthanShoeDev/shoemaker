import { Schema } from 'effect';

const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_NOT_IMPLEMENTED = 501;
const HTTP_SERVER_ERROR = 500;
const HTTP_BAD_GATEWAY = 502;

// Nobody usable is signed in: no session, an ended one, or a banned user's.
export class Unauthorized extends Schema.TaggedError<
  Unauthorized,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/Unauthorized',
  { message: Schema.String },
  { httpApiStatus: HTTP_UNAUTHORIZED },
) {}

// Somebody is signed in, and this is not theirs to do.
export class Forbidden extends Schema.TaggedError<
  Forbidden,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/Forbidden',
  { message: Schema.String },
  { httpApiStatus: HTTP_FORBIDDEN },
) {}

export class UserNotFound extends Schema.TaggedError<
  UserNotFound,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/UserNotFound',
  { id: Schema.String },
  { httpApiStatus: HTTP_NOT_FOUND },
) {}

// A role the project does not define.
export class UnknownRole extends Schema.TaggedError<
  UnknownRole,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/UnknownRole',
  { role: Schema.String },
  { httpApiStatus: HTTP_BAD_REQUEST },
) {}

export class EmailTaken extends Schema.TaggedError<
  EmailTaken,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/EmailTaken',
  { email: Schema.String },
  { httpApiStatus: HTTP_CONFLICT },
) {}

// An optional operation this project does not declare.
export class OperationUnsupported extends Schema.TaggedError<
  OperationUnsupported,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/OperationUnsupported',
  { operation: Schema.String },
  { httpApiStatus: HTTP_NOT_IMPLEMENTED },
) {}

// The mailer failed, perhaps after it had sent the link. Says nothing of why:
// what it failed on holds the link.
export class LinkNotSent extends Schema.TaggedError<
  LinkNotSent,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/LinkNotSent',
  {},
  { httpApiStatus: HTTP_BAD_GATEWAY },
) {}

// A host or an adapter wired in a way that must not serve requests: options
// that would make it unsafe, an address that is no origin, an endpoint outside
// the access check. Building its layer fails with it where it can; what is
// only known per request fails with it there.
export class AdminSetupError extends Schema.TaggedError<
  AdminSetupError,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/AdminSetupError',
  { message: Schema.String },
  { httpApiStatus: HTTP_SERVER_ERROR },
) {}

// Better Auth or the database answered with a record this package cannot read:
// a version it does not know, or a table it did not make. Names the record and
// holds none of its values, which may be an email or a session token.
export class MalformedRecord extends Schema.TaggedError<
  MalformedRecord,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/MalformedRecord',
  { record: Schema.String },
  { httpApiStatus: HTTP_SERVER_ERROR },
) {}

// The accounts' store failed, or left a change undone that it was asked to
// make: a server error, or a hook of the project that refused part of it.
export class AccountStoreFailed extends Schema.TaggedError<
  AccountStoreFailed,
  { readonly brand: unique symbol }
>()(
  'shoemaker-admin/core/errors/AccountStoreFailed',
  { message: Schema.String },
  { httpApiStatus: HTTP_SERVER_ERROR },
) {}
