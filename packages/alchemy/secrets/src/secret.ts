import * as Arr from 'effect/Array';
import * as Config from 'effect/Config';
import * as ConfigProvider from 'effect/ConfigProvider';
import type * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import type * as Redacted from 'effect/Redacted';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

export const TypeId = '~shoemaker-alchemy/Secret';

/** Who puts the value in the backend: a person (`alchemy-shell set`) or the stack (`Infisical.Secret`). */
export type FilledBy = 'person' | 'stack';

/** What a secret is, beside the `Config` that reads it. */
export interface Definition {
  /** The variable name, exactly as the backend stores it. */
  readonly name: string;
  /** What the value is and where it comes from, for people reading a report. */
  readonly description: string;
  /** Stages that need the value. `undefined` means every stage. */
  readonly stages: ReadonlyArray<string> | undefined;
  readonly filledBy: FilledBy;
  /** A missing value is not a failure. */
  readonly optional: boolean;
  /** Parse a raw value exactly as code reading the definition would. `undefined` is an absent value. */
  readonly parse: (
    raw: string | undefined,
  ) => Effect.Effect<unknown, Config.ConfigError>;
}

/** A `Config` that also carries its definition. Yield it to read the value. */
export interface Secret<A> extends Config.Config<A> {
  readonly [TypeId]: Definition;
}

export interface Options<A> {
  /** What the value is and where it comes from. Shown by `check` and stored as the backend's comment by `set`. */
  readonly description: string;
  /**
   * Validates the raw text. It applies when code reads the value and when
   * `check` and `set` see it.
   * @default Schema.NonEmptyString
   */
  readonly schema?: Schema.Codec<A, string>;
  /**
   * Stages that need the value, matched exactly. Omit for every stage.
   * Non-prod stages are named per developer and per pull request, so a
   * value needed outside prod is usually needed everywhere.
   */
  readonly stages?: ReadonlyArray<string>;
  /** @default "person" */
  readonly filledBy?: FilledBy;
}

export const isSecret = (u: unknown): u is Secret<unknown> =>
  Predicate.hasProperty(u, TypeId);

/** The name a definition reads, for a stack that writes the value under it. */
export const nameOf = (secret: Secret<unknown>) => secret[TypeId].name;

const make = <A>(
  config: Config.Config<A>,
  definition: Omit<Definition, 'parse'>,
): Secret<A> =>
  Object.assign(config, {
    [TypeId]: {
      ...definition,
      parse: (raw: string | undefined) =>
        config.parse(
          ConfigProvider.fromEnv({
            env: raw === undefined ? {} : { [definition.name]: raw },
            preserveEmptyStrings: true,
          }),
        ),
    },
  });

const definitionOf = (name: string, options: Options<unknown>) => ({
  name,
  description: options.description,
  stages: options.stages,
  filledBy: options.filledBy ?? 'person',
  optional: false,
});

/**
 * A secret read as `Redacted`, so it never prints by accident.
 *
 * ```ts
 * export const MacSigningP12 = Secret.redacted("MAC_SIGNING_P12_BASE64", {
 *   description: "Developer ID certificate, base64 .p12",
 *   stages: ["prod"],
 * });
 *
 * const p12 = yield* MacSigningP12;
 * ```
 */
export const redacted = (
  name: string,
  options: Options<string>,
): Secret<Redacted.Redacted> =>
  make(
    Config.schema(
      Schema.Redacted(options.schema ?? Schema.NonEmptyString),
      name,
    ),
    definitionOf(name, options),
  );

/** A value read as plain text: an account name, a URL, a region. */
export function string(name: string, options: Options<string>): Secret<string>;
export function string<A>(
  name: string,
  options: Options<A> & { readonly schema: Schema.Codec<A, string> },
): Secret<A>;
export function string<A>(name: string, options: Options<A>) {
  return options.schema === undefined
    ? make(
        Config.schema(Schema.NonEmptyString, name),
        definitionOf(name, options),
      )
    : make(Config.schema(options.schema, name), definitionOf(name, options));
}

/** The same secret, but a missing value reads as `Option.none()` and `check` doesn't fail on it. */
export const optional = <A>(secret: Secret<A>) => {
  const { parse: _parse, ...definition } = secret[TypeId];

  return make(Config.option(secret), { ...definition, optional: true });
};

/** The definition applies at this stage. */
export const appliesTo = (definition: Definition, stage: string) =>
  definition.stages === undefined || definition.stages.includes(stage);

/** A store refused or failed a request. The message never holds a value. */
export class StoreError extends Schema.TaggedError<
  StoreError,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/secrets/src/secret/StoreError', {
  message: Schema.String,
}) {}

/** One value to write. */
export interface WriteRequest {
  readonly name: string;
  readonly value: Redacted.Redacted;
  /** The definition's description, kept beside the value. */
  readonly comment: string;
  readonly stage: string;
}

/** Where `alchemy-shell set` writes a value a person holds. */
export interface Store<R = never> {
  /** Where a stage's values go, for logs: project, environment, folder. */
  readonly target: (stage: string) => Effect.Effect<string, StoreError, R>;
  /** The backend already holds a value under this name for the stage. */
  readonly exists: (
    name: string,
    stage: string,
  ) => Effect.Effect<boolean, StoreError, R>;
  /** Create or replace the value. */
  readonly write: (request: WriteRequest) => Effect.Effect<void, StoreError, R>;
}

export const CollectionTypeId = '~shoemaker-alchemy/SecretCollection';

/** Two different definitions use one name. */
export interface Duplicate {
  readonly name: string;
  /** The export names that define it. */
  readonly exports: ReadonlyArray<string>;
}

/** Every secret a repo defines, and where `set` writes. */
export interface Collection<R = never> {
  readonly [CollectionTypeId]: typeof CollectionTypeId;
  readonly definitions: ReadonlyArray<Definition>;
  readonly duplicates: ReadonlyArray<Duplicate>;
  readonly store: Store<R> | undefined;
}

export const isCollection = (u: unknown): u is Collection<unknown> =>
  Predicate.hasProperty(u, CollectionTypeId);

/**
 * Collect every `Secret` the given modules export. Export the result from
 * the stack entrypoint as `secretDefinitions`:
 *
 * ```ts
 * import * as RepoSecrets from "./secrets.ts";
 * export const secretDefinitions = Secret.all([RepoSecrets], { store: infisicalStore });
 * ```
 *
 * A name defined twice is reported by `check` and `set`, not thrown here, so
 * the stack itself still loads.
 */
export const all = <R = never>(
  /** Module namespace objects (`import * as`). */
  modules: ReadonlyArray<object>,
  options: { readonly store?: Store<R> } = {},
): Collection<R> => {
  const byName = new Map<
    string,
    Array<{ readonly key: string; readonly definition: Definition }>
  >();

  for (const module of modules) {
    if (!Predicate.isObject(module)) continue;

    for (const [key, value] of Rec.toEntries(module)) {
      if (!isSecret(value)) continue;
      const definition = value[TypeId];
      const seen = byName.get(definition.name) ?? [];

      if (!Arr.some(seen, (entry) => entry.definition === definition)) {
        seen.push({ key, definition });
      }

      byName.set(definition.name, seen);
    }
  }

  const definitions: Array<Definition> = [];
  const duplicates: Array<Duplicate> = [];

  for (const [name, entries] of byName) {
    const [first] = entries;

    if (first !== undefined) definitions.push(first.definition);

    if (entries.length > 1)
      duplicates.push({
        name,
        exports: Arr.map(entries, (entry) => entry.key),
      });
  }

  return {
    [CollectionTypeId]: CollectionTypeId,
    definitions: Arr.sort(definitions, (a: Definition, b: Definition) =>
      Str.localeCompare(a.name, b.name),
    ),
    duplicates,
    store: options.store,
  };
};
