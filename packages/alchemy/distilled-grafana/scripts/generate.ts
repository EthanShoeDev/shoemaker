// Generates `src/services` from the inputs `prepare.ts` fetched, with
// distilled's own OpenAPI converter and SDK compiler, configured as
// `@distilled.cloud/grafana` configures them.
//
//   bun distilled-grafana/scripts/prepare.ts && bun distilled-grafana/scripts/generate.ts
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Predicate from 'effect/Predicate';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

import { CODEGEN_DIR, DISTILLED_DIR, ROOT, SPECS, specFile } from './paths.ts';
import {
  anyPluginDataSource,
  dropMethods,
  type JsonRecord,
  keepPaths,
  nullableProperties,
  pipeline,
  statusErrors,
  structUnions,
  under,
  underNamespace,
} from './preprocess.ts';

// What these scripts use of distilled's private codegen package, which has no
// published types to import.
interface OpenApiCli {
  readonly runOpenApiConvert: (options: {
    readonly root: string;
    readonly patchesDir: false;
    readonly specs: ReadonlyArray<{
      readonly name: string;
      readonly specPath: string;
      // The document parsed from its JSON file; what it returns replaces it.
      readonly preprocess: (spec: Schema.Json) => JsonRecord;
      readonly options: {
        readonly namespace: string;
        readonly serviceName: string;
      };
    }>;
    readonly options: {
      readonly namespace: string;
      readonly serviceName: string;
      readonly defaultErrorStatuses: ReadonlyArray<string>;
      readonly successStatuses: ReadonlyArray<string>;
    };
  }) => Promise<void>;
}

interface GeneratorCli {
  readonly runGeneratorCli: (options: {
    readonly description: string;
    readonly root: string;
    readonly outDir: string;
    readonly convert: () => Promise<void>;
    readonly patchesDir: false;
    readonly finalize: (dir: string) => Effect.Effect<void>;
    // distilled's SdkSpec, which it exports no type for: ours is one.
    readonly spec: () => typeof grafanaSpec;
  }) => void;
}

interface Format {
  readonly runTool: (argv: ReadonlyArray<string>) => Effect.Effect<void>;
}

const exports =
  <A>(name: keyof A & string) =>
  (module: unknown): module is A =>
    Predicate.hasProperty(module, name) && Predicate.isFunction(module[name]);

class CodegenChanged extends Schema.TaggedError<
  CodegenChanged,
  { readonly brand: unique symbol }
>()('shoemaker-alchemy/distilled-grafana/scripts/generate/CodegenChanged', {
  file: Schema.String,
  cause: Schema.Unknown,
}) {
  override get message() {
    return `distilled's ${this.file} at DISTILLED_COMMIT doesn't export what this script calls`;
  }
}

const load = <A>(file: string, is: (module: unknown) => module is A) =>
  Effect.tryPromise({
    // dynamic-import -- the generator is in the checkout prepare.ts makes, not in node_modules
    try: () => import(`${DISTILLED_DIR}/packages/dev/src/codegen/${file}`),
    catch: (cause) => CodegenChanged.make({ file, cause }),
  }).pipe(
    Effect.filterOrFail(is, () =>
      CodegenChanged.make({ file, cause: undefined }),
    ),
  );

const [openApiCli, generatorCli, format] = await Effect.runPromise(
  Effect.all(
    [
      load('openapi-cli.ts', exports<OpenApiCli>('runOpenApiConvert')),
      load('cli.ts', exports<GeneratorCli>('runGeneratorCli')),
      load('format.ts', exports<Format>('runTool')),
    ],
    { concurrency: 1 },
  ),
);

const spec = (name: keyof typeof SPECS, serviceName: string) => ({
  name,
  specPath: specFile(SPECS[name]),
  options: { namespace: `com.grafana.apis.${name}`, serviceName },
});

// The paths kept are what the providers call. A `DELETE` on a collection
// deletes every object of its kind in the namespace (every contact point,
// every alert rule), and deleting the routing tree resets alert routing to
// Grafana's default, so the SDK has no way to send either.
const convert = () =>
  openApiCli.runOpenApiConvert({
    root: CODEGEN_DIR,
    patchesDir: false,
    specs: [
      {
        ...spec('dashboard', 'GrafanaDashboard'),
        preprocess: pipeline(
          keepPaths(/^\/dashboards(\/\{name\})?$/u),
          statusErrors(['dashboards']),
          structUnions,
          nullableProperties({
            DashboardThreshold: ['value'],
            DashboardV2RangeMapOptions: ['from', 'to'],
          }),
          underNamespace('dashboard.grafana.app', 'v2'),
        ),
      },
      {
        ...spec('folder', 'GrafanaFolder'),
        preprocess: pipeline(
          keepPaths(/^\/folders(\/\{name\})?$/u),
          statusErrors(['folders']),
          underNamespace('folder.grafana.app', 'v1'),
        ),
      },
      {
        ...spec('alertingRules', 'GrafanaAlertingRules'),
        preprocess: pipeline(
          keepPaths(/^\/alertrules(\/\{name\})?$/u),
          statusErrors(['alertrules']),
          dropMethods({ '/alertrules': ['delete'] }),
          underNamespace('rules.alerting.grafana.app', 'v1beta1'),
        ),
      },
      {
        ...spec('alertingNotifications', 'GrafanaAlertingNotifications'),
        preprocess: pipeline(
          keepPaths(/^\/(receivers|routingtrees)(\/\{name\})?$/u),
          statusErrors(['receivers', 'routingtrees']),
          dropMethods({
            '/receivers': ['delete'],
            '/routingtrees': ['delete'],
            '/routingtrees/{name}': ['delete'],
          }),
          underNamespace('notifications.alerting.grafana.app', 'v1beta1'),
        ),
      },
      {
        ...spec('dataSources', 'GrafanaDataSources'),
        preprocess: pipeline(
          keepPaths(/^\/datasources(\/\{name\})?$/u),
          statusErrors(['datasources']),
          dropMethods({ '/datasources': ['delete'] }),
          anyPluginDataSource,
          underNamespace('{group}', 'v0alpha1'),
        ),
      },
      // The classic data source calls: `Grafana.DataSource` on a Grafana
      // without the data source API, and its create everywhere, since
      // Grafana 13.4's data source API fails a create by a service account
      // (it parses the caller's id, `service-account:<n>`, as a number).
      {
        ...spec('classic', 'GrafanaClassic'),
        preprocess: pipeline(
          keepPaths(/^\/datasources(\/uid\/\{uid\})?$/u),
          dropMethods({ '/datasources': ['get'] }),
          under('/api'),
        ),
      },
    ],
    options: {
      namespace: 'com.grafana.apis',
      serviceName: 'GrafanaApis',
      // Statuses every operation can answer, subtracted from each one's own
      // list: 404 and 409 stay out so the reads and creates keep them typed.
      defaultErrorStatuses: ['401', '403', '429', '500', '502', '503', '504'],
      successStatuses: ['200', '201', '202'],
    },
  });

// `@distilled.cloud/grafana`'s spec at DISTILLED_COMMIT, unchanged.
const grafanaSpec = {
  nullableTrait: 'com.distilled.openapi#nullable',
  errorMatchersTrait: 'com.distilled.openapi#errorMatchers',
  extraBindings: [
    {
      trait: 'com.distilled.openapi#rawResponse',
      binding: 'rawResponse',
      pipe: 'T.RawResponse()',
      rootPipe: 'T.RawResponseRoot()',
    },
  ],
  memberTraitPipes: { 'smithy.api#sensitive': 'T.SensitiveValue' },
  union: ({
    name,
    caseTargets,
    tsRef,
  }: {
    readonly name: string;
    readonly caseTargets: ReadonlyArray<string>;
    readonly tsRef: (target: string) => string;
  }) => [
    `export type ${name} = ${Arr.join(Arr.map(caseTargets, tsRef), ' | ') || 'unknown'};`,
    `export const ${name} = S.Unknown as any as S.Schema<${name}>;\n`,
  ],
  operationDecl: {
    contextType: 'GrafanaOpContext',
    commonErrorType: 'GrafanaOpError',
    // Core's list, imported under its own name rather than a second one.
    serviceErrors: 'API_ERRORS',
    protocol: 'GrafanaProtocol',
    retry: 'Retry.Retry',
  },
  sourceNote: `Grafana's API documents`,
  postProcess: (code: string) =>
    Str.includes('Redacted.Redacted<')(code)
      ? Str.replace(
          `import * as S from "@distilled.cloud/core/schema-lite";\n`,
          `import * as S from "@distilled.cloud/core/schema-lite";\nimport * as Redacted from "effect/Redacted";\n`,
        )(code)
      : code,
};

generatorCli.runGeneratorCli({
  description: 'Generate the Grafana app-platform Effect SDK',
  root: CODEGEN_DIR,
  outDir: `${ROOT}/src/services`,
  convert,
  patchesDir: false,
  // Formatted as distilled formats its packages, not as this repository does.
  finalize: (dir) =>
    format.runTool([
      'bun',
      'x',
      'oxfmt',
      '-c',
      `${DISTILLED_DIR}/oxfmt.config.ts`,
      dir,
    ]),
  spec: () => grafanaSpec,
});
