import * as Cloudflare from '@alchemy.run/cloudflare';
import { PkgRegistry } from '@alchemy.run/pkg/Registry';
import * as Alchemy from 'alchemy';
import { ByteSize, Config, Duration, Effect } from 'effect';

import { refuseOtherAccounts } from './alchemy.account.ts';
import { PREVIEW_REGISTRY } from './scripts/lib/pack-preview.ts';
import { stackSecrets } from './stacks/infisical.ts';

refuseOtherAccounts();

// The preview registry (Alchemy's @alchemy.run/pkg): every push to main and
// every pull request publishes installable builds of this repo's packages
// (.github/workflows/preview.yml). Deployed by hand at stage prod with
// `bun run infra:deploy`; no workflow deploys it.
export default Alchemy.Stack(
  'shoemaker',
  {
    providers: Cloudflare.providers(),
    state: Cloudflare.state(),
    secrets: stackSecrets,
  },
  Effect.gen(function* () {
    const registry = yield* PkgRegistry('Pkg', {
      worker: { domain: new URL(PREVIEW_REGISTRY).host },
      // The App only writes check runs and comments and reads Actions runs.
      github: {
        appId: Config.String('GH_APP_ID'),
        privateKey: Config.Redacted('GH_APP_PRIVATE_KEY'),
      },
      policy: {
        repos: ['EthanShoeDev/shoemaker'],
        ttl: Duration.weeks(1),
        keepLatest: ['main'],
        // A full set packs to about 0.9 MB, the CLI to 0.6 MB.
        maxPackageSize: ByteSize.megabytes(10),
      },
    });
    return { url: registry.url.as<string>() };
  }),
);
