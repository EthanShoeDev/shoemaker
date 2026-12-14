import { defineConfig } from 'oxfmt';
import { defineShoemakerFormat } from 'shoemaker-oxfmt-config';

export default defineConfig(
  defineShoemakerFormat({
    ignorePatterns: [
      // Reference clones of the repos shoemaker standardizes; read-only.
      '.external/**',
      // OpenSpec's own layout.
      'openspec/**',
      // distilled's generator output, formatted by distilled's own config.
      'packages/alchemy/distilled-grafana/src/services/**',
    ],
  }),
);
