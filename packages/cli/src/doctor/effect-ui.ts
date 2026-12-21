import { Array, Effect, String } from 'effect';

import { hasDep } from '../checks/workspace.ts';
import { fail, manifestsOf, pass } from './shared.ts';
import type { DoctorCheck, Finding } from './types.ts';

// An effect-ui app server-renders unless its config says `rendering: 'spa'`.
// Sync rewrites vite.config.ts but never the seeds, so an app whose server
// entry is gone (or that was a SPA) fails its build.
export const effectUiServerEntry: DoctorCheck = {
  id: 'effect-ui-server-entry',
  description: 'A server-rendered Effect UI app has src/entry.server.ts',
  run: Effect.fnUntraced(function* (repo) {
    const configs = yield* repo.glob('apps/*/vite.config.ts');
    const findings: Array<Finding> = [];
    let rendered = 0;

    yield* Effect.forEach(
      configs,
      Effect.fnUntraced(function* (path) {
        const source = (yield* repo.read(path)) ?? '';

        if (
          !/['"](?:@effect|effect)\/ui\/html\/HtmlServerVite['"]/u.test(source)
        )
          return;
        rendered += 1;
        const dir = String.replace(/\/vite\.config\.ts$/u, '')(path);

        if (!(yield* repo.exists(`${dir}/src/entry.server.ts`))) {
          findings.push(
            fail(`${dir} server-renders but has no src/entry.server.ts`, {
              path: dir,
              fix: `set \`rendering: 'spa'\` on this app in shoemaker.config.ts and sync to keep it client-only, or add the server entry a new shoemaker Effect UI app has (src/entry.server.ts exporting the HtmlServerHttp Layer and \`prerender\`)`,
            }),
          );
        }
      }),
      { concurrency: 1, discard: true },
    );

    return rendered > 0 && findings.length === 0
      ? [pass('every server-rendered Effect UI app has its server entry')]
      : findings;
  }),
};

const METRO_CONFIGS = [
  'metro.config.ts',
  'metro.config.js',
  'metro.config.cjs',
];

// Without Effect UI's wrapper, Metro bundles a release build from the
// sources itself: no Vite pre-bundle, so `effect` is not tree-shaken.
export const effectUiMetro: DoctorCheck = {
  id: 'effect-ui-metro',
  description:
    "An Effect UI native app's Metro config wraps Expo's with NativeMetro.withEffectUi",
  run: Effect.fnUntraced(function* (repo) {
    const manifests = yield* manifestsOf(repo);

    const apps = Array.filter(manifests, (manifest) =>
      hasDep(manifest.pkg, '@effect/ui-native'),
    );

    const findings: Array<Finding> = [];

    yield* Effect.forEach(
      apps,
      Effect.fnUntraced(function* ({ dir }) {
        const configs = yield* Effect.filter(METRO_CONFIGS, (file) =>
          repo.exists(`${dir}/${file}`),
        );

        const path = `${dir}/${configs[0] ?? 'metro.config.ts'}`;
        const source = (yield* repo.read(path)) ?? '';

        if (!String.includes('withEffectUi')(source)) {
          findings.push(
            fail(
              `${dir} depends on @effect/ui-native, but its Metro config does not wrap Expo's: release builds would bundle without the Vite pre-bundle`,
              {
                path,
                fix: "export `NativeMetro.withEffectUi(getDefaultConfig(__dirname))` (import `NativeMetro` from '@effect/ui-native/node'), as `shoemaker sync` writes it for an effect-ui-native app",
              },
            ),
          );
        }
      }),
      { concurrency: 1, discard: true },
    );

    return apps.length > 0 && findings.length === 0
      ? [pass("every Effect UI native app wraps Expo's Metro config")]
      : findings;
  }),
};

export const effectUiChecks = [effectUiServerEntry, effectUiMetro];
