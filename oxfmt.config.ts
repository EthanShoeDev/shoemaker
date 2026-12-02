import { defineConfig } from 'oxfmt';
import { defineShoemakerFormat } from 'shoemaker-oxfmt-config';

export default defineConfig(
  defineShoemakerFormat({
    ignorePatterns: [
      // Reference clones of the repos shoemaker standardizes; read-only.
      '.external/**',
      // OpenSpec's own layout.
      'openspec/**',
      // Alchemy's board example, vendored as written (packages/board/README.md).
      'packages/board/{domain,server,cli,web}/**',
      // Alchemy resources in upstream's style (packages/alchemy/README.md).
      'packages/alchemy/*/src/**',
    ],
  }),
);
