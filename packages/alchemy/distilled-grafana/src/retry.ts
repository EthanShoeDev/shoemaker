import {
  type Policy,
  throttlingFactory,
  transientFactory,
} from '@distilled.cloud/core/retry';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

export {
  capped,
  type Factory,
  jittered,
  makeDefault,
  type Options,
  type Policy,
  throttlingFactory,
  throttlingOptions,
  transientFactory,
  transientOptions,
} from '@distilled.cloud/core/retry';

/** The retry policy every Grafana call below it uses. */
export class Retry extends Context.Service<Retry, Policy>()(
  'shoemaker-alchemy/distilled-grafana/src/retry',
) {}

export const policy = (optionsOrFactory: Policy) =>
  Effect.provide(Layer.succeed(Retry, optionsOrFactory));

export const none = Effect.provide(
  Layer.succeed(Retry, { while: () => false }),
);

export const throttling = policy(throttlingFactory);

export const transient = policy(transientFactory);
