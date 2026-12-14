import { KeyPairProvider } from 'alchemy/KeyPair';
import * as Layer from 'effect/Layer';

import { ProvisionProvider } from './provision.ts';

/**
 * Registers `Ssh.Provision`, and `Alchemy.KeyPair` for a key to log in with,
 * as other providers that take one do.
 */
// oxlint-disable-next-line effecttsgo/lazy-effect -- Alchemy's providers() API: matches every package, and can take options later
export const providers = () =>
  Layer.mergeAll(ProvisionProvider(), KeyPairProvider());
