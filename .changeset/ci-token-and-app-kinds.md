---
'shoemaker': patch
---

Four fixes found while moving an Effect UI site on a custom domain to
Cloudflare deploys with `infra.ci`:

- `stacks/github.ts` and README no longer say Cloudflare OAuth can't mint
  tokens. It can, with the "Account API Token Provisioning" scope, which
  alchemy's Basic Scopes leave out. The profile that runs `infra:github` needs
  OAuth with All Scopes (or Custom Scopes with that one ticked), or an API
  token with API Tokens Write.
- When an app has a `domain`, the CI deploy token gets a second policy: Zone
  Read, Workers Routes Write and DNS Write on the account's zones. Without it,
  the first CI deploy can't find the zone or attach the custom domain. A
  comment now marks which account groups every deploy needs and which only
  hand-added KV, R2, D1, Queues or Pages resources need.
- Changing an app's `kind` swaps its starter files. The lock records each
  app's kind. Sync replaces starter files nobody edited, writes deleted ones
  again, removes the old kind's untouched files the new kind lacks, and
  reports edited ones as conflicts (`--force` replaces them). Doctor flags a
  kind change that hasn't been synced.
- `shoemaker doctor` and `adopt` name gitignored folders holding TypeScript
  outside `.external/`. The root typecheck and lint read them on your machine
  only, so CI passes while local runs fail.

`stacks/github.ts` is a starter file, so sync doesn't rewrite it. In a repo
with a Cloudflare `infra.ci`:

1. In `stacks/github.ts`, replace the comment that begins "The profile's
   Cloudflare login must be an API token" with:

   ```ts
   // The profile's Cloudflare login must be able to create API tokens: OAuth
   // with the "Account API Token Provisioning" scope (All Scopes, or Custom
   // Scopes with it ticked; Basic Scopes leave it out), or an API token with
   // API Tokens Write. Without it, DeployToken fails with "Unauthorized to
   // access requested resource": re-authorize with
   // `bunx alchemy profile edit --reconfigure Cloudflare`.
   ```

2. If any app in `shoemaker.config.ts` has a `domain`, add this entry after
   the existing one in `DeployToken`'s `policies` array:

   ```ts
   // The apps' custom domains, on every zone of the account. Replace
   // `zone.*` with `zone.<zone id>` to limit it to one zone.
   {
     effect: 'allow',
     permissionGroups: ['Zone Read', 'Workers Routes Write', 'DNS Write'],
     resources: {
       [`com.cloudflare.api.account.${accountId}`]: {
         'com.cloudflare.api.account.zone.*': '*',
       },
     },
   },
   ```

3. If `bun run infra:github` has failed with "Unauthorized to access
   requested resource", run
   `bunx alchemy profile edit --reconfigure Cloudflare`, choose OAuth, then
   All Scopes (or Custom Scopes with "Account API Token Provisioning").
4. Run `bun run infra:github` from your machine so the token gets the new
   policy, then watch the next CI deploy. If it fails on a permission, the
   error names the group to add to the zone policy.
5. Move any gitignored reference clones that hold TypeScript into
   `.external/` (and gitignore `.external/`). `shoemaker doctor` lists them.
