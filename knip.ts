import type { KnipConfiguration } from 'knip';
import { defineKnipConfig } from 'shoemaker-knip-config';

// Annotated: TypeScript 7.1 names the inferred type by shoemaker-knip-config's
// own node_modules/knip, which a declaration cannot reference (TS2883).
const config: KnipConfiguration = defineKnipConfig({
  ignore: [
    // Reference clones of the repos shoemaker standardizes; read-only.
    '.external/**',
    // RuleTester fixture repo: its package.json files and modules exist only
    // to be resolved by the path-based rules under test.
    'packages/oxlint-plugins/test/fixtures/**',
  ],
  workspaces: {
    '.': {
      // Root scripts run by path from package.json, turbo and CI, and the
      // stacks alchemy deploys by path (`infra:github`, `infra:infisical`).
      entry: ['*.ts', 'scripts/**/*.ts', 'infra/**/*.run.ts'],
      // scripts/publish-package.ts spawns the pinned npm for trusted
      // publishing; knip does not see binaries run from child processes.
      ignoreDependencies: ['npm'],
    },
    'packages/alchemy': {
      // Stack entrypoints the shell tests hand alchemy-shell by path.
      entry: ['test/fixtures/*-stack.ts'],
      // distilled's code generator imports it from the checkout
      // `generate:grafana` makes, which knip does not see.
      ignoreDependencies: ['rolldown'],
    },
    'packages/board': {
      // Loaded by path: the app's Worker (Board's `main` for it), and the web
      // app's entry and build config (the package's `build` script).
      entry: ['web/src/entry.ts', 'web/src/worker.ts', 'web/vite.config.ts'],
    },
    'packages/wiki': {
      // Loaded by path: the fixture host's config, which `wiki check` imports
      // from the wiki folder it checks, and the site's entries, which
      // site/index.html and the Vite plugin name.
      entry: [
        'test/fixtures/*/wiki/wiki.config.ts',
        'test/fixtures/stack/alchemy.run.ts',
        'site/src/entry.client.ts',
        'site/src/entry.server.ts',
      ],
    },
    'packages/cli': {
      ignoreDependencies: [
        // Not imported: pinned so installs of the published package resolve
        // @effect/platform-bun's `^` range to the same version as `effect`.
        '@effect/platform-node-shared',
        // The tests spawn its binary, which knip does not see.
        'rulesync',
      ],
    },
    'packages/edgehog': {
      // Run by path: the recorder, the Worker it bundles, the benchmark, and
      // what a test runs under Bun.
      entry: [
        'scripts/record-sentry.ts',
        'scripts/sentry/worker.ts',
        'bench/local.ts',
        'bench/scratch/alchemy.run.ts',
        'bench/scratch/drive.ts',
        'test/support/bun-smoke.ts',
        'test/workers/{run,plain,kept,alchemy}.ts',
      ],
    },
    'packages/spanoptic': {
      ignoreDependencies: ['@effect/platform-node-shared'],
    },
  },
});

export default config;
