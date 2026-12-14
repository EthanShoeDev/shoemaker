import { defineConfig } from 'oxfmt';
import { defineShoemakerFormat } from 'shoemaker-oxfmt-config';

export default defineConfig(
  defineShoemakerFormat({
    ignorePatterns: [
      // Reference clones of the repos shoemaker standardizes; read-only.
      '.external/**',
      // OpenSpec's own layout.
      'openspec/**',
      // Don't add exemptions like the one below for new code: everything is
      // to meet these rules, and this is to go once board is brought under them.
      // Alchemy's board example, vendored as written (packages/board/README.md).
      'packages/board/{domain,server,cli,web}/**',
    ],
  }),
);
