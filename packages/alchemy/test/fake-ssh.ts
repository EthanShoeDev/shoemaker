import * as Schema from 'effect/Schema';

import * as Ssh from '../ssh/src/index.ts';

const NoVars = Schema.Struct({});

type NoVars = typeof NoVars;

/**
 * `Ssh.Testing.host`, plus `run` for a recipe body written inline, so a
 * step's decisions can be pinned without a host or a recipe module.
 */
export const fakeClient = (
  respond: Ssh.Testing.Respond,
  options: Parameters<typeof Ssh.Testing.host>[1] = {},
) => {
  const host = Ssh.Testing.host(respond, options);

  return {
    issued: host.issued,
    /** Run `body` as a recipe in `mode` against the fake host. */
    run: (
      body: Ssh.RecipeDefinition<NoVars>['run'],
      mode: Ssh.Mode = 'apply',
      handlers?: Ssh.RecipeDefinition<NoVars>['handlers'],
    ) =>
      host.run(
        Ssh.make({
          main: import.meta.url,
          name: 'test',
          vars: NoVars,
          handlers,
          run: body,
        }),
        { vars: {}, mode },
      ),
  };
};
