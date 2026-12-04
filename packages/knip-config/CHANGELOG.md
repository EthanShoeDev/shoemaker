# shoemaker-knip-config

## 0.2.16

No changes in this release.

## 0.2.15

No changes in this release.

## 0.2.14

### Patch Changes

- [`30e0a47`](https://github.com/EthanShoeDev/shoemaker/commit/30e0a475db3248e1fbafab56eb7eef19a153bb24) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Replace varlock and secretspec with Alchemy-only secrets (`secrets: 'infisical' | 'none'`)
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

## 0.2.13

### Patch Changes

- [`79d0b67`](https://github.com/EthanShoeDev/shoemaker/commit/79d0b6766d9b4e5e917a5fbcc110b5bab20667da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - `tmp/` stays out of every check. The root `tsconfig.json` excludes `tmp`,
  `dist` and `coverage`: `tsc` doesn't read `.gitignore`, so the root
  `typecheck` was type-checking clones left in `tmp/`. oxlint, oxfmt, knip and
  jscpd now ignore `**/tmp/**` explicitly instead of only through `.gitignore`.
  `shoemaker sync` rewrites `tsconfig.json` and `.jscpd.json`.

## 0.2.12

No changes in this release.

## 0.2.11

No changes in this release.

## 0.2.10

No changes in this release.

## 0.2.9

No changes in this release.

## 0.2.8

No changes in this release.

## 0.2.7

No changes in this release.

## 0.2.6

No changes in this release.

## 0.2.5

No changes in this release.

## 0.2.4

No changes in this release.

## 0.2.3

No changes in this release.

## 0.2.2

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

### Patch Changes

- [`8799d00`](https://github.com/EthanShoeDev/shoemaker/commit/8799d00e71dd531643f87ef153189dfab614a2da) Thanks [@EthanShoeDev](https://github.com/EthanShoeDev)! - Ignore `.external/` (reference repos cloned for agents to read) instead of
  `docs/cloned-repos-as-docs/`: generated repos gitignore it, and the shared
  oxlint, oxfmt and knip configs, jscpd and VS Code skip it.

## 0.1.1

No changes in this release.
