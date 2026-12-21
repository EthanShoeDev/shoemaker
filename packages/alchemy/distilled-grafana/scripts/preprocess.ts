// Rewrites of Grafana's API documents before distilled converts them. The
// converter's `preprocess` hook hands over the parsed document unchecked and
// converts whatever the hook returns, so `pipeline` decodes it as JSON once
// and each step returns a new document.
import * as Arr from 'effect/Array';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

// A JSON object of the document, as the repo's own JSON helpers name it.
export type JsonRecord = Rec.ReadonlyRecord<string, Schema.Json>;

type Step = (spec: JsonRecord) => JsonRecord;

// Thrown, not failed: the converter calls these hooks outside Effect.
class SpecChanged extends Schema.TaggedError<
  SpecChanged,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/distilled-grafana/scripts/preprocess/SpecChanged', {
  message: Schema.String,
}) {}

const isJsonArray = (
  value: Schema.Json | undefined,
): value is Schema.JsonArray => Arr.isArray(value);

// Returned as JsonRecord, not narrowed: narrowing keeps Schema's JsonObject,
// an interface that shares its name with a value, which no-misused-spread
// takes for a class instance.
const recordOf = (value: Schema.Json | undefined): JsonRecord | undefined =>
  Predicate.isObjectKeyword(value) && !isJsonArray(value) ? value : undefined;

/** The object `parent` holds at `key`; SpecChanged names `where` without one. */
const objectAt = (parent: JsonRecord, key: string, where: string) => {
  const value = recordOf(parent[key]);

  if (value === undefined) {
    throw SpecChanged.make({
      message: `${where} is not in Grafana's document`,
    });
  }

  return value;
};

const pathsOf = (spec: JsonRecord) => objectAt(spec, 'paths', 'paths');

const withPaths = (spec: JsonRecord, paths: JsonRecord) => ({
  ...spec,
  paths,
});

const schemasOf = (spec: JsonRecord) =>
  recordOf(recordOf(spec.components)?.schemas);

const withSchemas = (spec: JsonRecord, schemas: JsonRecord) => ({
  ...spec,
  components: { ...recordOf(spec.components), schemas },
});

const Document = Schema.Record(Schema.String, Schema.Json);

/** Decodes a document as JSON, then runs `steps` over it in order. */
export const pipeline =
  (...steps: ReadonlyArray<Step>) =>
  (document: Schema.Json) => {
    const decoded = Schema.decodeUnknownOption(Document)(document);

    if (Option.isNone(decoded)) {
      throw SpecChanged.make({
        message: "Grafana's document is not a JSON object",
      });
    }

    return Arr.reduce(steps, decoded.value, (spec, step) => step(spec));
  };

const REF = '#/components/schemas/';

const refTarget = (property: Schema.Json) => {
  const ref = recordOf(property)?.$ref;

  return Predicate.isString(ref) && Str.startsWith(REF)(ref)
    ? Str.slice(REF.length)(ref)
    : undefined;
};

/**
 * The cases of a union Grafana's generator wrote as a struct, or `undefined`.
 * `AutoGridLayoutKindOrGridLayoutKind` has one optional property per case,
 * each a reference to `<prefix><property>`, and the wire carries the case
 * itself (`{ kind: "GridLayout", spec }`), not the struct around it.
 */
const unionCases = (name: string, schema: Schema.Json) => {
  const properties = recordOf(recordOf(schema)?.properties);

  if (properties === undefined) return undefined;
  const cases = Rec.toEntries(properties);

  if (cases.length < 2) return undefined;

  const targets = Arr.map(cases, ([property, value]) => {
    const target = refTarget(value);

    return target !== undefined && Str.endsWith(property)(target)
      ? target
      : undefined;
  });

  const prefix = Arr.head(cases).pipe(
    Option.zipWith(
      Arr.head(targets),
      (entry, target) => [entry, target] as const,
    ),
    Option.match({
      onNone: () => undefined,
      onSome: ([[property], target]) =>
        target === undefined
          ? undefined
          : Str.slice(0, -property.length)(target),
    }),
  );

  if (prefix === undefined || !Str.startsWith(prefix)(name)) return undefined;

  // The name must be exactly its cases joined by `Or`, in some order.
  const rest = Arr.reduce(
    Arr.sort(
      Arr.map(cases, ([property]) => property),
      lengthDescending,
    ),
    Str.slice(prefix.length)(name),
    (remaining, property) => Str.replace(property, '')(remaining),
  );

  const isUnion =
    Arr.every(
      targets,
      (target, index) => target === `${prefix}${cases[index]?.[0] ?? ''}`,
    ) && rest === Str.repeat(cases.length - 1)('Or');

  return isUnion
    ? Arr.map(cases, ([property]) => `${prefix}${property}`)
    : undefined;
};

const lengthDescending = Order.flip(
  Order.mapInput(Order.Number, (value: string) => value.length),
);

/** Rewrites every union-as-struct (see `unionCases`) as the `oneOf` it is. */
export const structUnions: Step = (spec) => {
  const schemas = schemasOf(spec);

  if (schemas === undefined) return spec;

  return withSchemas(
    spec,
    Rec.map(schemas, (schema, name) => {
      const cases = unionCases(name, schema);

      return cases === undefined
        ? schema
        : { oneOf: Arr.map(cases, (target) => ({ $ref: `${REF}${target}` })) };
    }),
  );
};

/** Drops every path `keep` does not match. */
export const keepPaths =
  (keep: RegExp): Step =>
  (spec) =>
    withPaths(
      spec,
      Rec.filter(pathsOf(spec), (_, path) => keep.test(path)),
    );

/**
 * Grafana's documents are relative to their group (`/folders`) and declare no
 * server, so every path moves under `/apis/<group>/<version>/namespaces/{namespace}`
 * with the namespace as an ordinary path parameter.
 */
const pathParameter = (name: string) => ({
  name,
  in: 'path',
  required: true,
  schema: { type: 'string' },
});

/**
 * Prefixes every path with `/apis/<group>/<version>/namespaces/{namespace}`.
 * A `group` of `{group}` makes the group a parameter too.
 */
export const underNamespace =
  (group: string, version: string): Step =>
  (spec) => {
    const added = [
      ...(group === '{group}' ? [pathParameter('group')] : []),
      pathParameter('namespace'),
    ];

    return withPaths(
      spec,
      Rec.fromEntries(
        Arr.map(Rec.toEntries(pathsOf(spec)), ([path, value]) => {
          const item = recordOf(value);

          if (item === undefined) {
            throw SpecChanged.make({
              message: `'${path}' is not a path item`,
            });
          }

          const parameters = isJsonArray(item.parameters)
            ? item.parameters
            : [];

          return [
            `/apis/${group}/${version}/namespaces/{namespace}${path}`,
            { ...item, parameters: [...parameters, ...added] },
          ] as const;
        }),
      ),
    );
  };

/**
 * Makes the testdata plugin's `DataSource` any plugin's: its `spec` becomes
 * the `UnstructuredSpec` every plugin's is (title, url, auth and free-form
 * `jsonData`), and its `apiVersion` any group's, not only testdata's.
 */
export const anyPluginDataSource: Step = (spec) => {
  const schemas = schemasOf(spec) ?? {};
  const dataSource = recordOf(schemas.DataSource);
  const properties = recordOf(dataSource?.properties);

  if (
    schemas.UnstructuredSpec === undefined ||
    dataSource === undefined ||
    properties === undefined
  ) {
    throw SpecChanged.make({
      message: 'DataSource or UnstructuredSpec is not in the document',
    });
  }

  return withSchemas(spec, {
    ...schemas,
    DataSource: {
      ...dataSource,
      properties: {
        ...properties,
        apiVersion: { type: 'string' },
        spec: { $ref: `${REF}UnstructuredSpec` },
      },
    },
  });
};

/**
 * Marks properties nullable that Grafana's documents give as plain numbers
 * though the server sends and accepts `null` there. Their descriptions say so
 * ("Value null means -Infinity"): the base step of every threshold in
 * Grafana's own exports has `value: null`.
 */
export const nullableProperties =
  (properties: Readonly<Record<string, ReadonlyArray<string>>>): Step =>
  (spec) =>
    withSchemas(
      spec,
      Arr.reduce(
        Rec.toEntries(properties),
        schemasOf(spec) ?? {},
        (schemas, [name, names]) => {
          const schema = recordOf(schemas[name]);
          const own = recordOf(schema?.properties);

          if (schema === undefined || own === undefined) {
            throw SpecChanged.make({
              message: `${name} is not in the document`,
            });
          }

          const missing = Arr.findFirst(
            names,
            (property) => recordOf(own[property]) === undefined,
          );

          if (Option.isSome(missing)) {
            throw SpecChanged.make({
              message: `${name} has no '${missing.value}'`,
            });
          }

          return {
            ...schemas,
            [name]: {
              ...schema,
              properties: Rec.map(own, (value, property) => {
                const marked = recordOf(value);

                return Arr.contains(names, property) && marked !== undefined
                  ? { ...marked, nullable: true }
                  : value;
              }),
            },
          };
        },
      ),
    );

/** Prefixes every path, as `/api` for the classic API's `servers` entry. */
export const under =
  (prefix: string): Step =>
  (spec) =>
    withPaths(
      spec,
      Rec.fromEntries(
        Arr.map(
          Rec.toEntries(pathsOf(spec)),
          ([path, item]) => [`${prefix}${path}`, item] as const,
        ),
      ),
    );

/** Removes methods from a kept path; fails if one is already gone. */
export const dropMethods =
  (drop: Readonly<Record<string, ReadonlyArray<string>>>): Step =>
  (spec) =>
    withPaths(
      spec,
      Arr.reduce(
        Rec.toEntries(drop),
        pathsOf(spec),
        (paths, [path, methods]) => {
          const item = objectAt(paths, path, `'${path}'`);

          const absent = Arr.findFirst(
            methods,
            (method) => !Rec.has(item, method),
          );

          if (Option.isSome(absent)) {
            throw SpecChanged.make({
              message: `'${path}' has no '${absent.value}' to drop`,
            });
          }

          return {
            ...paths,
            [path]: Rec.filter(
              item,
              (_, method) => !Arr.contains(methods, method),
            ),
          };
        },
      ),
    );

/** `operation` with `response` under `code`, if it lists responses at all. */
const withResponse = (
  operation: Schema.Json,
  code: string,
  response: JsonRecord,
) => {
  const record = recordOf(operation);
  const responses = recordOf(record?.responses);

  return record === undefined || responses === undefined
    ? operation
    : { ...record, responses: { ...responses, [code]: response } };
};

/**
 * Grafana documents no error response on any app-platform operation, though
 * the server answers Kubernetes `Status` bodies. Without these, `NotFound`
 * and `Conflict` aren't typed errors a provider can catch.
 */
export const statusErrors =
  (kinds: ReadonlyArray<string>): Step =>
  (spec) => {
    const status = (description: string) => ({
      description,
      content: {
        'application/json': { schema: { $ref: '#/components/schemas/Status' } },
      },
    });

    return withPaths(
      spec,
      Arr.reduce(kinds, pathsOf(spec), (paths, kind) => {
        const collection = objectAt(paths, `/${kind}`, `'/${kind}'`);
        const single = objectAt(paths, `/${kind}/{name}`, `'/${kind}/{name}'`);

        return {
          ...paths,
          [`/${kind}`]: Rec.map(collection, (operation, method) =>
            method === 'post'
              ? withResponse(operation, '409', status('Conflict'))
              : operation,
          ),
          [`/${kind}/{name}`]: Rec.map(single, (operation, method) =>
            Arr.contains(['get', 'put', 'delete', 'patch'], method)
              ? withResponse(operation, '404', status('Not Found'))
              : operation,
          ),
        };
      }),
    );
  };
