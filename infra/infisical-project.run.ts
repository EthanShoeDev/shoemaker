import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import { Effect, Layer } from 'effect';

import { refuseOtherAccounts } from '../alchemy.account.ts';
import * as Infisical from '../packages/alchemy/infisical/src/index.ts';
import { infisicalGuard } from './infisical-guard.ts';
import { INFISICAL_PROJECT } from './infisical.ts';

refuseOtherAccounts();

// The Infisical project the other stacks read their secrets from. Deploy it
// first, from a workstation, with `bun run infra:infisical`: it reads no
// secrets, so it runs before the project exists. Its Infisical access is the
// alchemy profile's, whose identity needs permission to create projects and
// becomes the project's admin. No workflow runs it.
export default Alchemy.Stack(
  'shoemaker-infisical',
  {
    providers: Layer.mergeAll(Cloudflare.providers(), Infisical.providers()),
    state: Cloudflare.state(),
    secrets: [infisicalGuard],
  },
  Effect.gen(function* () {
    // Infisical refuses to delete it, so `alchemy destroy` can't take every
    // secret with it.
    const project = yield* Infisical.Project('Project', {
      slug: INFISICAL_PROJECT,
      deleteProtection: true,
    });

    return { project: project.id };
  }),
);
