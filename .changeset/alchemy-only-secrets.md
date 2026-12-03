---
'shoemaker': patch
'shoemaker-knip-config': patch
---

Replace varlock and secretspec with Alchemy-only secrets (`secrets: 'infisical' | 'none'`)
and the `alchemy-shell` runner (`bun run shell --stage <stage> -- <command>`).

Migration steps for existing repos:

1. **Config.**
   - If `secrets` is `'varlock'` or `'secretspec'` and `infra` is alchemy with a remote state store (`cloudflare` or `aws`), set `secrets: 'infisical'`.
   - If the repo needs secrets without alchemy, add `infra: { kind: 'alchemy', deploy: 'none', state: 'cloudflare' | 'aws', infisicalProject: '<slug>' }` and set `secrets: 'infisical'`.
   - Otherwise set `secrets: 'none'`.
2. **Values.** Check that every value in `.env.schema` defaults, `secretspec.toml` defaults or any dotenv file is in Infisical (or is a `Config` default in code for non-secrets). Ask the person to move any that aren't, and never print secret values.
3. **Delete:**
   - `.env.schema`, `secretspec.toml` and every dotenv file except `.env.example`;
   - the `varlock` / `@varlock/*` dependencies (and catalog entries) and every `varlock` key in `package.json`;
   - `varlockVitePlugin` in any seed Vite config;
   - `APP_ENV` reads;
   - `secretspec` in `nixPackages`;
   - the `varlock` option passed to `shoemaker-oxlint-config`.
4. **Code.** Replace `import { ENV } from 'varlock/env'`: Effect code reads `Config` (`Config.Redacted` for secrets), and non-Effect code (Vite, Expo, plain scripts) reads `process.env`, which `alchemy-shell` fills.
5. **Sync.** Run `shoemaker sync`, which rewrites app scripts to `alchemy-shell` and adds the root `shell` script (if any `package.json` reports a conflict from step 3, merge it or re-run with `--force '**/package.json'`). Then run `bun install`.
6. **Check.** Run `shoemaker doctor` until it passes. If the alchemy profile has no Infisical login, set it up with the command `stacks/infisical.ts` names.
7. **Prove it.** Run `bun run shell -- true`. The runner prints `Loaded <n> values for stage <stage>`; a count of 0 means the stack loaded nothing. It never prints values.
