import { String } from 'effect';
import { Route } from 'effect/ui';

/** Every page is at its address; `/*` also catches addresses with no page. */
export const SiteRoute = Route.union({
  Home: Route.make('/'),
  Page: Route.make('/*'),
});

export type SiteRoute = typeof SiteRoute.Type;

/** The page address a route names, always with a trailing slash. */
export const addressOfRoute = (route: SiteRoute) =>
  SiteRoute.match(route, {
    Home: () => '/',
    Page: ({ params }) => {
      const path = String.replaceAll(/^\/+|\/+$/gu, '')(params['*']);

      return path === '' ? '/' : `/${path}/`;
    },
  });
