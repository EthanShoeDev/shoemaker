import { Schema } from 'effect';
import { HttpStatus } from 'effect/http';

// A project the host did not declare.
export class FlagProjectNotFound extends Schema.TaggedError<
  FlagProjectNotFound,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagProjectNotFound',
  { projectId: Schema.Int },
  { httpApiStatus: HttpStatus.fromLiteral('NotFound') },
) {}

export class FlagNotFound extends Schema.TaggedError<
  FlagNotFound,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagNotFound',
  { id: Schema.String },
  { httpApiStatus: HttpStatus.fromLiteral('NotFound') },
) {}

export class FlagKeyTaken extends Schema.TaggedError<
  FlagKeyTaken,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagKeyTaken',
  { key: Schema.String },
  { httpApiStatus: HttpStatus.fromLiteral('Conflict') },
) {}

// Somebody changed the flag after the caller read it.
export class FlagChanged extends Schema.TaggedError<
  FlagChanged,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagChanged',
  { id: Schema.String },
  { httpApiStatus: HttpStatus.fromLiteral('Conflict') },
) {}

// A row this version cannot read, so it would not know what it replaced.
export class FlagUnreadable extends Schema.TaggedError<
  FlagUnreadable,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagUnreadable',
  { id: Schema.String },
  { httpApiStatus: HttpStatus.fromLiteral('Conflict') },
) {}

// Applications ask for a flag by its type, so it keeps it.
export class FlagTypeFixed extends Schema.TaggedError<
  FlagTypeFixed,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagTypeFixed',
  { id: Schema.String },
  { httpApiStatus: HttpStatus.fromLiteral('UnprocessableEntity') },
) {}

export class FlagLimitReached extends Schema.TaggedError<
  FlagLimitReached,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagLimitReached',
  { limit: Schema.Literals(['flags', 'bytes']), maximum: Schema.Int },
  { httpApiStatus: HttpStatus.fromLiteral('UnprocessableEntity') },
) {}

// Storage could not answer.
export class FlagsUnavailable extends Schema.TaggedError<
  FlagsUnavailable,
  { readonly brand: unique symbol }
>()('shoemaker-edgehog/core/flag-errors/FlagsUnavailable', {
  cause: Schema.Defect(),
}) {}

// What an admin is told when storage could not answer: the cause, which can
// name tables and hosts, stays in the server's log.
export class FlagStoreUnavailable extends Schema.TaggedError<
  FlagStoreUnavailable,
  { readonly brand: unique symbol }
>()(
  'shoemaker-edgehog/core/flag-errors/FlagStoreUnavailable',
  {},
  { httpApiStatus: HttpStatus.fromLiteral('ServiceUnavailable') },
) {}
