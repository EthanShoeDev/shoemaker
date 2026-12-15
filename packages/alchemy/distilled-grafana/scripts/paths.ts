import * as Arr from 'effect/Array';
import * as Str from 'effect/String';

/** distilled's commit that released `@distilled.cloud/core` 1.0.0-rc.23. */
export const DISTILLED_COMMIT = 'b1af7f4edf3e20b41b27941f86e3099b0d51c80e';

/** The Grafana release whose API documents the SDK is generated from. */
export const GRAFANA_REF = 'v13.4.0';

const APIS = 'packages/grafana-openapi/src/apis';

/**
 * Where in Grafana's repository each document is: the newest version Grafana
 * serves of each group the providers write.
 */
export const SPECS = {
  dashboard: `${APIS}/dashboard.grafana.app-v2.json`,
  folder: `${APIS}/folder.grafana.app-v1.json`,
  alertingRules: `${APIS}/rules.alerting.grafana.app-v1beta1.json`,
  alertingNotifications: `${APIS}/notifications.alerting.grafana.app-v1beta1.json`,
  // Every data source plugin serves the same API in its own group
  // (`prometheus.datasource.grafana.app`); Grafana publishes the document of
  // only this one.
  dataSources: `${APIS}/grafana-testdata-datasource.datasource.grafana.app-v0alpha1.json`,
  // The classic `/api`, for the one call the data source API fails (see
  // `classic` in generate.ts).
  classic: 'public/openapi3.json',
} as const;

/** The SDK's root: `src/services` is written under it. */
export const ROOT = `${import.meta.dirname}/..`;

const CACHE = `${ROOT}/../.cache`;

export const DISTILLED_DIR = `${CACHE}/distilled`;

export const SPECS_DIR = `${CACHE}/grafana-specs`;

/** Where `prepare.ts` saves a document: under its own file name. */
export const specFile = (repositoryPath: string) =>
  `${SPECS_DIR}/${Arr.lastNonEmpty(Str.split(repositoryPath, '/'))}`;

/**
 * The generator's package root. It ends a run by stamping the date into a
 * `package.json` there, so it gets a throwaway one instead of this package's.
 */
export const CODEGEN_DIR = `${CACHE}/codegen/grafana`;
