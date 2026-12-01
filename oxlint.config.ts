import { defineConfig } from 'oxlint';
import { defineShoemakerConfig } from 'shoemaker-oxlint-config';

export default defineConfig(
  defineShoemakerConfig({
    scope: 'shoemaker',
    ignorePatterns: [
      // Reference clones of the repos shoemaker standardizes; read-only.
      '.external/**',
      // The vendored anti-slop plugin (packages/oxlint-plugins/src/vendor/anti-slop/UPSTREAM.md)
      // is linted upstream; its own rules flag the patterns it is written with.
      'packages/oxlint-plugins/src/vendor/**',
    ],
    overrides: [
      {
        // Rule options and package.json manifests arrive as untyped JSON, and
        // the published config and plugin packages deliberately carry no
        // effect dependency, so effect/Schema is not there to decode them with.
        files: [
          'packages/oxlint-plugins/**',
          'packages/oxlint-config/**',
          'packages/oxfmt-config/**',
          'packages/knip-config/**',
        ],
        rules: {
          // `typeof` is the only narrowing available without effect/Schema.
          'anti-slop/no-runtime-typeof': 'off',
          // Native array methods are all there is without effect/Array.
          'effecttsgo/prefer-effect-array': 'off',
          // Native Object.keys/entries are all there is without effect/Record.
          'effecttsgo/prefer-effect-record': 'off',
          // Native string methods are all there is without effect/String.
          'effecttsgo/prefer-effect-string': 'off',
          // JSON.parse is all there is without effect/Schema.
          'effecttsgo/global-json': 'off',
        },
      },
      {
        // The config factory resolves plugin paths with node:url at load time,
        // inside oxlint's Node host; there is no Effect runtime there.
        files: ['packages/oxlint-config/**'],
        rules: {
          // node:url's fileURLToPath turns import.meta.resolve into a path.
          'effecttsgo/node-builtin-import': 'off',
        },
      },
      {
        // Repo scripts drive the CLI's internals (renderJson, the config
        // schema, versions.ts) before anything is published.
        files: [
          'scripts/lib/**',
          'scripts/publish-manifest.ts',
          'scripts/update-openspec-skills.ts',
          'scripts/update-versions.ts',
        ],
        rules: {
          // Reaching into packages/cli/src is the point: it uses unpublished code.
          'import-boundaries/no-cross-package-relative-imports': 'off',
        },
      },
      {
        // The e2e test packs every package with the repo scripts that publish
        // them, so it reuses scripts/lib instead of a copy; the Alchemy pin
        // test covers update-versions' scripts/lib logic, which has no
        // package of its own to test it in.
        files: [
          'packages/cli/test/e2e.test.ts',
          'packages/cli/test/alchemy-pin.test.ts',
        ],
        rules: {
          'import-boundaries/no-cross-package-relative-imports': 'off',
        },
      },
    ],
  }),
);
