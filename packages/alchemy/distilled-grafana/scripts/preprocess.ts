// Rewrites of Grafana's API documents before distilled converts them. Each
// one mutates `spec.paths` in place, as the converter's `preprocess` hook
// expects.
import * as Arr from 'effect/Array';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Predicate from 'effect/Predicate';
import * as Rec from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

export interface Spec {
  paths: Record<string, unknown>;
  components?: { schemas?: Record<string, unknown> };
}

type Step = (spec: Spec) => void;

// Thrown, not failed: the converter calls these hooks outside Effect.
class SpecChanged extends Schema.TaggedError<
  SpecChanged,
  { readonly brand: unique symbol }
>()('SpecChanged', { message: Schema.String }) {}

const methodsOf = (spec: Spec, path: string) => {
  const item = spec.paths[path];
  if (!Predicate.isObject(item)) {
    throw SpecChanged.make({
      message: `'${path}' is not in Grafana's document`,
    });
  }
  // A path item's values are operation objects, keyed by HTTP method.
  return item as Record<string, { responses?: Record<string, unknown> }>;
};

export const pipeline =
  (...steps: ReadonlyArray<Step>): Step =>
  (spec) => {
    for (const step of steps) step(spec);
  };

const REF = '#/components/schemas/';

const refTarget = (property: unknown) =>
  Predicate.hasProperty(property, '$ref') && Predicate.isString(property.$ref)
    ? Str.startsWith(REF)(property.$ref)
      ? Str.slice(REF.length)(property.$ref)
      : undefined
    : undefined;

/**
 * The cases of a union Grafana's generator wrote as a struct, or `undefined`.
 * `AutoGridLayoutKindOrGridLayoutKind` has one optional property per case,
 * each a reference to `<prefix><property>`, and the wire carries the case
 * itself (`{ kind: "GridLayout", spec }`), not the struct around it.
 */
const unionCases = (name: string, schema: unknown) => {
  if (!Predicate.hasProperty(schema, 'properties')) return undefined;
  if (!Predicate.isObject(schema.properties)) return undefined;
  const cases = Rec.toEntries(schema.properties);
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
  const schemas = spec.components?.schemas;
  if (schemas === undefined) return;
  for (const [name, schema] of Rec.toEntries(schemas)) {
    const cases = unionCases(name, schema);
    if (cases !== undefined) {
      schemas[name] = {
        oneOf: Arr.map(cases, (target) => ({ $ref: `${REF}${target}` })),
      };
    }
  }
};

/** Drops every path `keep` does not match. */
export const keepPaths =
  (keep: RegExp): Step =>
  (spec) => {
    spec.paths = Rec.filter(spec.paths, (_, path) => keep.test(path));
  };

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
    spec.paths = Rec.fromEntries(
      Arr.map(Rec.toEntries(spec.paths), ([path, item]) => {
        const parameters = Predicate.hasProperty(item, 'parameters')
          ? item.parameters
          : undefined;
        return [
          `/apis/${group}/${version}/namespaces/{namespace}${path}`,
          {
            ...(Predicate.isObject(item) ? item : {}),
            parameters: [
              ...(Arr.isArray(parameters) ? parameters : []),
              ...added,
            ],
          },
        ] as const;
      }),
    );
  };

/**
 * Makes the testdata plugin's `DataSource` any plugin's: its `spec` becomes
 * the `UnstructuredSpec` every plugin's is (title, url, auth and free-form
 * `jsonData`), and its `apiVersion` any group's, not only testdata's.
 */
export const anyPluginDataSource: Step = (spec) => {
  const schemas = spec.components?.schemas;
  const dataSource = schemas?.DataSource;
  if (
    schemas?.UnstructuredSpec === undefined ||
    !Predicate.hasProperty(dataSource, 'properties') ||
    !Predicate.isObject(dataSource.properties)
  ) {
    throw SpecChanged.make({
      message: 'DataSource or UnstructuredSpec is not in the document',
    });
  }
  schemas.DataSource = {
    ...dataSource,
    properties: {
      ...dataSource.properties,
      apiVersion: { type: 'string' },
      spec: { $ref: `${REF}UnstructuredSpec` },
    },
  };
};

/** Prefixes every path, as `/api` for the classic API's `servers` entry. */
export const under =
  (prefix: string): Step =>
  (spec) => {
    spec.paths = Rec.fromEntries(
      Arr.map(
        Rec.toEntries(spec.paths),
        ([path, item]) => [`${prefix}${path}`, item] as const,
      ),
    );
  };

/** Removes methods from a kept path; fails if one is already gone. */
export const dropMethods =
  (drop: Readonly<Record<string, ReadonlyArray<string>>>): Step =>
  (spec) => {
    for (const [path, methods] of Rec.toEntries(drop)) {
      const item = methodsOf(spec, path);
      for (const method of methods) {
        if (!Rec.has(item, method)) {
          throw SpecChanged.make({
            message: `'${path}' has no '${method}' to drop`,
          });
        }
      }
      spec.paths[path] = Rec.filter(
        item,
        (_, method) => !Arr.contains(methods, method),
      );
    }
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
    for (const kind of kinds) {
      const create = methodsOf(spec, `/${kind}`).post;
      if (create?.responses !== undefined) {
        create.responses['409'] = status('Conflict');
      }
      const item = methodsOf(spec, `/${kind}/{name}`);
      for (const method of ['get', 'put', 'delete', 'patch']) {
        const operation = item[method];
        if (operation?.responses !== undefined) {
          operation.responses['404'] = status('Not Found');
        }
      }
    }
  };
