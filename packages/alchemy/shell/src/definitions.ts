import { UserFacingError } from 'alchemy/UserFacingError';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Record from 'effect/Record';
import * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import {
  checkAll,
  formatFinding,
  isFailure,
  type Finding,
} from '../../secrets/src/check.ts';
import {
  appliesTo,
  type Collection,
  type Store,
} from '../../secrets/src/secret.ts';
import type { LoadedStackSecrets, StoreServices } from './load.ts';

export class SecretDefinitionsError extends Schema.TaggedError<
  SecretDefinitionsError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/shell/src/definitions/SecretDefinitionsError', {
  message: Schema.String,
}) {
  readonly [UserFacingError] = true;
}

const fail = (message: string) =>
  Effect.fail(SecretDefinitionsError.make({ message }));

/** Two definitions of one name make every check ambiguous, so nothing runs. */
export const rejectDuplicates = (collection: Collection<unknown>) =>
  collection.duplicates.length === 0
    ? Effect.void
    : fail(
        `Secrets defined more than once: ${Arr.join(
          Arr.map(
            collection.duplicates,
            ({ name, exports }) =>
              `${name} (exports ${Arr.join(exports, ' and ')})`,
          ),
          ', ',
        )}. Keep one definition of each name.`,
      );

/** The entrypoint's collection, or a message saying how to add one. */
export const requireDefinitions = Effect.fn('alchemyShell.requireDefinitions')(
  function* (secrets: LoadedStackSecrets, entrypoint: string) {
    const collection = secrets.definitions;

    if (collection === undefined) {
      return yield* fail(
        `${entrypoint} defines no secrets. Export them from it: export const secretDefinitions = Secret.all([...], { store }) (shoemaker-alchemy/secrets).`,
      );
    }

    yield* rejectDuplicates(collection);

    return collection;
  },
);

/**
 * The values the stack's sources gave: what `check` proves the backend holds.
 * The shell counts only where the stack's list places it.
 */
export const sourcedValues = (secrets: LoadedStackSecrets) =>
  secrets.shellIsSource === true ? secrets.env : secrets.loaded;

/** Names the stage loaded that no definition names, for `check` to note. */
export const undefinedNames = (
  collection: Collection<unknown>,
  values: Readonly<Record<string, string>>,
) => {
  const defined = new Set(
    Arr.map(collection.definitions, (definition) => definition.name),
  );

  return Arr.sort(
    Arr.filter(
      Record.keys(values),
      (name) =>
        !defined.has(name) &&
        name !== 'ALCHEMY_STAGE' &&
        name !== 'ALCHEMY_PROFILE',
    ),
    Str.Order,
  );
};

/** Check the collection's definitions (or just `names`) against an environment. */
export const checkDefinitions = Effect.fn('alchemyShell.checkDefinitions')(
  function* (
    collection: Collection<unknown>,
    values: Readonly<Record<string, string>>,
    stage: string,
    names?: ReadonlyArray<string>,
  ) {
    const definitions =
      names === undefined
        ? collection.definitions
        : Arr.filter(collection.definitions, (definition) =>
            Arr.contains(names, definition.name),
          );

    const findings = yield* checkAll(definitions, values, stage);

    return { findings, failures: Arr.filter(findings, isFailure) };
  },
);

/** A store's effect, run against the same services loading used. */
export const withStoreServices = <A, E>(
  secrets: LoadedStackSecrets,
  effect: Effect.Effect<A, E, StoreServices>,
) => Effect.provideContext(effect, secrets.services);

/** The report `check` and the pre-check print. */
export const formatReport = (
  stage: string,
  target: string | undefined,
  findings: ReadonlyArray<Finding>,
  extra: ReadonlyArray<string> = [],
) => {
  const header =
    target === undefined
      ? `Secrets for stage ${stage}:`
      : `Secrets for stage ${stage} (${target}):`;

  const failed = Arr.filter(findings, isFailure).length;

  const summary =
    failed === 0
      ? `All ${findings.length} defined values for stage ${stage} are present.`
      : `${failed} of ${findings.length} defined values for stage ${stage} are missing, empty or invalid.`;

  return `${Arr.join(
    [header, ...Arr.map(findings, formatFinding), ...extra, summary],
    '\n',
  )}\n`;
};

export const storeTarget = (
  secrets: LoadedStackSecrets,
  store: Store<StoreServices> | undefined,
) =>
  store === undefined
    ? Effect.undefined
    : withStoreServices(secrets, store.target(secrets.stage)).pipe(
        Effect.map((target): string | undefined => target),
        Effect.orElseSucceed(() => undefined),
      );

/** Strip one trailing newline, as files and clipboard pastes end in one. */
export const trimTrailingNewline = (value: string) =>
  Str.endsWith('\r\n')(value)
    ? Str.slice(0, -2)(value)
    : Str.endsWith('\n')(value)
      ? Str.slice(0, -1)(value)
      : value;

export interface SetOptions {
  readonly name: string;
  readonly value: Redacted.Redacted;
  readonly replace: boolean;
}

/**
 * Validate a value a person holds against its definition, then write it to
 * the collection's store. Logs where it wrote, never the value.
 */
export const setSecret = Effect.fn('alchemyShell.setSecret')(function* (
  secrets: LoadedStackSecrets,
  collection: Collection<StoreServices>,
  options: SetOptions,
) {
  const { stage } = secrets;

  const found = Arr.findFirst(
    collection.definitions,
    (candidate) => candidate.name === options.name,
  );

  if (Option.isNone(found)) {
    return yield* fail(
      `${options.name} has no definition. Define it with Secret.redacted or Secret.string in a module secretDefinitions collects, then set it.`,
    );
  }

  const definition = found.value;

  if (definition.filledBy === 'stack') {
    return yield* fail(
      `The stack writes ${options.name} (filledBy: 'stack'); deploy that stack instead of setting it by hand.`,
    );
  }

  if (!appliesTo(definition, stage)) {
    return yield* fail(
      `${options.name} is defined for stage ${Arr.join(definition.stages ?? [], ', ')} only, not ${stage}. Pass --stage.`,
    );
  }

  const store = collection.store;

  if (store === undefined) {
    return yield* fail(
      'secretDefinitions names no store to write to: pass { store } to Secret.all in the stack entrypoint.',
    );
  }

  const raw = Redacted.value(options.value);

  if (raw === '') {
    return yield* fail(
      `No value given for ${options.name}: pipe it on standard input.`,
    );
  }

  const [finding] = yield* checkAll(
    [definition],
    { [options.name]: raw },
    stage,
  );

  if (finding !== undefined && isFailure(finding)) {
    return yield* fail(
      `The value for ${options.name} is ${finding.status}${finding.reason === undefined ? '' : `: ${finding.reason}`}. Nothing was written.`,
    );
  }

  const target = yield* withStoreServices(secrets, store.target(stage));

  if (
    !options.replace &&
    (yield* withStoreServices(secrets, store.exists(options.name, stage)))
  ) {
    return yield* fail(
      `${options.name} already has a value in ${target}. Pass --replace to overwrite it.`,
    );
  }

  yield* withStoreServices(
    secrets,
    store.write({
      name: options.name,
      value: options.value,
      comment: definition.description,
      stage,
    }),
  );
  yield* Effect.logInfo('shell.secret_written').pipe(
    Effect.annotateLogs({ name: options.name, target }),
  );
});
