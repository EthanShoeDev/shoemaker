import * as Contributions from 'alchemy/Contributions';

export default Contributions.make({
  name: 'grafana',
  auth: Contributions.lazy(
    // dynamic-import -- every alchemy CLI start imports this module, so the provider's code loads only when its login is used
    () => import('./auth-provider.ts'),
    (module) => module.GrafanaAuth,
  ),
});
