export { type AnyAuth, type AuthInstance } from './better-auth/instance.ts';

export {
  type AdminPlugin,
  type AdminPluginBrand,
  adminPlugin,
  type GuardedOptions,
  type PluginAccess,
  UnsafeAuthOptions,
} from './better-auth/plugin.ts';

export { authHandler } from './better-auth/handler.ts';

export { directoryLayer } from './better-auth/directory.ts';

export { passwordLinksLayer } from './better-auth/links.ts';

export { sessionsLayer } from './better-auth/sessions.ts';
