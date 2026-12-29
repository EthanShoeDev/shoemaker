---
'shoemaker': patch
'shoemaker-alchemy': patch
---

Log in to Infisical in the browser. `bun run secrets:login`
(`alchemy-shell login`) opens the self-hosted instance's login page and stores
your account's token in the repo's alchemy profile, replacing the
`infisical user get token | alchemy profile edit` pipe.
`alchemy profile edit` offers the same **Browser login** for Infisical.

- The login lasts about 10 days. Once it expires, every stack names the command
  that logs in again.
- A profile with a machine identity's login keeps it unless `--replace` is
  passed.
- `alchemy-shell login` was a way to run a program named `login`; that is now
  `alchemy-shell -- login`.

Existing repos: `bun run shoemaker:sync`, then `bun install`. A repo whose
`infra/infisical.ts` or `infra/infisical-guard.ts` is `unmanaged` gets the
script but not the expiry message.
