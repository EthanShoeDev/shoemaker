# `gitea/`: a provider Alchemy doesn't have

Upstream: nothing for Gitea. The nearest is
[alchemy-run/alchemy#1425](https://github.com/alchemy-run/alchemy/pull/1425),
"feat(forgejo): Forgejo provider for self-hosted instances" (open). Forgejo is
a fork of Gitea. This folder has that pull request's Actions secrets and
variables, for one repository, under Gitea's name.

Written against Alchemy `2.0.0-beta.88`, after `@alchemy.run/github`'s
`Secret`, `Secrets`, `Variable` and `Variables`, and against Gitea `v28.4.0`'s
API and source. `src/` would be an upstream `packages/gitea/src/`, once
brought to upstream's style (below).

## The SDK is Forgejo's

There is no `@distilled.cloud/gitea`, so the calls go through
`@distilled.cloud/forgejo`. The routes used here, their request bodies and the
required response fields are the same in both. What differs:

- Gitea's secrets and variables also have a `description`, which Forgejo's API
  doesn't. The SDK can't send one, and Gitea clears a description on any
  write that leaves it out.
- The credentials service is Forgejo's, so a stack can't also use a provider
  built on that SDK for another instance.

Check both again before using another operation of the SDK.

## Choices

- **Location is case-insensitive.** Gitea ignores case in the owner,
  repository and name. A change of case is therefore not a replacement, which
  would write the secret and then delete it. `@alchemy.run/github` compares
  them exactly.
- **Renamed repositories.** Gitea answers a renamed repository's old path with
  a 301, and `fetch` repeats a `DELETE` at the new one. Deletes first check
  that the repository still has the name they were given, so a stack updated
  to the new name keeps its secrets. That check needs the token to read the
  repository.
- **Ownership.** Gitea records nobody as the maker of a secret or variable, so
  one already there needs `--adopt`, as `Infisical.Folder` and #1425 do.
  `@alchemy.run/github` overwrites it.
- **Repository scope only.** Gitea also has organization and user secrets and
  variables; nothing needs them yet.
- **No `baseUrl` prop.** The instance is part of the login. After moving to
  another instance, `alchemy deploy --force` writes everything there.

## Porting back to a pull request

Here the folder meets this repo's oxlint, oxfmt and jscpd. Upstream's rules
are fewer and its style differs, so a port into an upstream pull request
undoes these:

1. Rename files to upstream's PascalCase: `auth-provider.ts` →
   `AuthProvider.ts`, `contributions.ts` → `Contributions.ts`,
   `credentials.ts` → `Credentials.ts`, `location.ts` → `Location.ts`,
   `providers.ts` → `Providers.ts`, `secret.ts` → `Secret.ts`, `secrets.ts` →
   `Secrets.ts`, `variable.ts` → `Variable.ts`, `variables.ts` →
   `Variables.ts`. Fix the relative imports.
2. Native methods where this repo asks for `effect/Array`, `effect/String`
   and `effect/Record` (`.some`, `.toUpperCase`, `Object.entries`).
3. `SecretAttributes` back to `export interface SecretAttributes extends
   Location {}`, as `@alchemy.run/github` writes it.
4. `Redacted.Redacted<string>` where this repo drops the default type
   argument.
5. The `{ concurrency: 1 }` options and the generator-free `diff`s
   (`Effect.sync`) can stay; upstream writes both forms.
6. Drop the four `lazy-effect` disables (the rule is off upstream) and the
   `// dynamic-import --` comment in `contributions.ts`.
7. Format with upstream's `.oxfmtrc.json` (double quotes, width 100, sorted
   imports) and run its `oxlint` with `typeAware`.

## Deleted when

Alchemy ships a Gitea provider, or a Forgejo one that is tested against Gitea.
Compare its props and attributes with these, and change the imports. If its
resource types aren't `Gitea.Secret` and `Gitea.Variable`, deploy the new ones
with `--adopt`, after removing the old ones from state rather than destroying
them.
