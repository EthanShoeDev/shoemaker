import * as Cloudflare from '@alchemy.run/cloudflare';
import * as GitHub from '@alchemy.run/github';
import * as Alchemy from 'alchemy';
import { Config, Effect, Layer } from 'effect';

import { refuseOtherAccounts } from '../alchemy.account.ts';
import { ACTIONS_SECRETS } from './actions-secrets.ts';
import { stackSecrets } from './infisical.ts';

refuseOtherAccounts();

// This repository's Actions secrets and variables, from Infisical. Deploy it
// from a workstation with `bun run infra:github`, after `infra:deploy`, and
// again whenever a value changes in Infisical; no workflow runs it. Its
// GitHub access is the alchemy profile's (`alchemy profile edit --add
// GitHub`, then `gh auth login` with the `repo` scope).
const owner = 'EthanShoeDev';
const repository = 'shoemaker';

export default Alchemy.Stack(
  'shoemaker-github',
  {
    providers: Layer.mergeAll(Cloudflare.providers(), GitHub.providers()),
    state: Cloudflare.state(),
    secrets: stackSecrets,
  },
  Effect.gen(function* () {
    yield* Effect.forEach(
      ACTIONS_SECRETS,
      Effect.fnUntraced(function* (name) {
        yield* GitHub.Secret(name, {
          owner,
          repository,
          name,
          value: yield* Config.Redacted(name),
        });
      }),
      { concurrency: 1, discard: true },
    );

    // The preview workflow runs only once the registry is deployed, which
    // this stack's deploy follows.
    yield* GitHub.Variable('PkgRegistryReady', {
      owner,
      repository,
      name: 'PKG_REGISTRY_READY',
      value: 'true',
    });
  }),
);
