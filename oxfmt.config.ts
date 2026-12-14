import { defineConfig } from 'oxfmt';
import { defineShoemakerFormat } from 'shoemaker-oxfmt-config';

export default defineConfig(
  defineShoemakerFormat({
    ignorePatterns: [
      // Reference clones of the repos shoemaker standardizes; read-only.
      '.external/**',
      // OpenSpec's own layout.
      'openspec/**',
      // Don't add exemptions like the two below for new code: everything is
      // to meet these rules, and these are to shrink until they're gone.
      // Alchemy's board example, vendored as written (packages/board/README.md).
      'packages/board/{domain,server,cli,web}/**',
      // Alchemy resources in upstream's style (packages/alchemy/README.md);
      // ssh/ follows ours.
      'packages/alchemy/{gitea,infisical,secrets,shell,stack-secrets}/src/**',
    ],
  }),
);
