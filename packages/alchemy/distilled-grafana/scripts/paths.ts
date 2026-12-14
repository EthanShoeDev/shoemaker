/** distilled's commit that released `@distilled.cloud/core` 1.0.0-rc.23. */
export const DISTILLED_COMMIT = 'b1af7f4edf3e20b41b27941f86e3099b0d51c80e';

/** The Grafana release whose API documents the SDK is generated from. */
export const GRAFANA_REF = 'v13.4.0';

/** The newest version Grafana serves of each group the providers write. */
export const SPECS = {
  dashboard: 'dashboard.grafana.app-v2.json',
  folder: 'folder.grafana.app-v1.json',
  alertingRules: 'rules.alerting.grafana.app-v1beta1.json',
  alertingNotifications: 'notifications.alerting.grafana.app-v1beta1.json',
} as const;

/** The SDK's root: `src/services` is written under it. */
export const ROOT = `${import.meta.dirname}/..`;

const CACHE = `${ROOT}/../.cache`;

export const DISTILLED_DIR = `${CACHE}/distilled`;

export const SPECS_DIR = `${CACHE}/grafana-specs`;

/**
 * The generator's package root. It ends a run by stamping the date into a
 * `package.json` there, so it gets a throwaway one instead of this package's.
 */
export const CODEGEN_DIR = `${CACHE}/codegen/grafana`;
