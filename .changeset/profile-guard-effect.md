---
'shoemaker': patch
---

Generated code now passes the new Effect rules (runs only at entry points,
typed failures, deterministic error tags) with no disable comments:

- `infra/profile.ts`: `refuseOtherProfiles` is an Effect that fails with
  `ProfileRefused`. A stack runs it at import with
  `Effect.runSync(refuseOtherProfiles)`, which throws the same message as
  before. `doctor`'s `alchemy-profile` check looks for that call.
- `infra/infisical.ts`: with CI, `infisicalProject` is a `Config` that fails
  with a `ConfigError` when `infra.infisicalProject` is unset, in place of a
  defect. `yield* infisicalProject` is unchanged.
- The error tags in `infra/profile.ts`, `infra/infisical.ts` and
  `infra/infisical-guard.ts` are keyed by the repo's root package:
  `<root>/infra/infisical-guard/InfisicalHostMismatch`,
  `<root>/infra/infisical/MissingInfisicalProject`,
  `<root>/infra/profile/ProfileRefused`.
- A shared frontend package's `src/api-client.ts`: before an app seeds its
  transport, a request fails with an `HttpClientError` (a `TransportError`
  with the same message) instead of dying.
- A TanStack Start app's `src/api.server.ts` reads the page request's cookie
  with `Option.liftThrowable`, not `try`/`catch`.
- `AGENTS.md` says which files may run an Effect and that failures stay typed.

To bring an existing repo along (sync rewrites the `infra/` modules and
`AGENTS.md`; the rest are seeds it never touches):

1. **Update.** Run `bunx shoemaker sync`, then `bun install`.
2. **Stacks.** In `alchemy.run.ts` and every `infra/**/*.run.ts`, replace
   `refuseOtherProfiles();` with `Effect.runSync(refuseOtherProfiles);`, and
   add `Effect` to the file's `import { … } from 'effect'` if it is missing.
   `bunx shoemaker doctor` reports any stack still calling the old form.
3. **Frontend package.** If the repo has `packages/<frontend>/src/api-client.ts`,
   replace the `Effect.die(…)` default of `apiTransportAtom` with a client
   whose every request fails: define
   `const unseeded = HttpClient.make((request) => Effect.fail(new HttpClientError.HttpClientError({ reason: new HttpClientError.TransportError({ request, description: '<the old message>' }) })))`,
   make the atom `Atom.make(Layer.succeed(HttpClient.HttpClient, unseeded))`,
   and import `HttpClientError` from `effect/http`.
4. **TanStack Start app.** If `apps/<app>/src/api.server.ts` has a
   `pageCookie` with `try`/`catch`, replace it with
   `const requestHeaders = Option.liftThrowable(getRequestHeaders);` and in
   `inProcessFetch` read
   `Option.flatMapNullishOr(requestHeaders(), (headers) => headers.get('cookie'))`,
   setting the header only when it is `Some`.
5. **Root scripts.** A root `*.ts` that runs an Effect (`BunRuntime.runMain`,
   `Effect.runPromise`) moves under `scripts/`, where entry points live;
   fix its relative imports.
6. **Tags.** Search for the old tags `'MissingInfisicalProject'` and
   `'InfisicalHostMismatch'` in `catchTag` or `_tag` checks and use the new
   keys.
7. **Check.** Run `bunx turbo run lint:check typecheck --continue`.
