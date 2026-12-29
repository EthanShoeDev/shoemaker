import * as Contributions from 'alchemy/Contributions';

export default Contributions.make({
  // Not upstream's `infisical`: the first contribution with a name wins, and this one adds to upstream's.
  name: 'shoemaker-infisical',
  auth: Contributions.lazy(
    // dynamic-import -- every alchemy CLI start imports this module, so the provider's code loads only when its login is used
    () => import('./auth-provider.ts'),
    (module) => module.InfisicalBrowserAuth,
  ),
});
