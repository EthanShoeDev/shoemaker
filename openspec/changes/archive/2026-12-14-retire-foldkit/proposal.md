# Proposal

## Why

Shoemaker is an Effect UI family now: it stopped generating Foldkit in `add-effect-ui-app`, but kept code, specs and planning text that still talk about Foldkit as something a repo might be on. That keeps a retired framework alive in the CLI and makes the open changes read as if a Foldkit admin were the target.

## What Changes

- **BREAKING** A config with `kind: 'foldkit'` no longer gets the dedicated `RetiredAppKind` error. It fails like any other unknown kind. The porting steps stay in the CLI's changelog, and this change's changeset points to them.
- `adopt` no longer names `foldkit` among the dependencies that make a package app-shaped.
- The kind-change scenarios in `starter-files` use the kinds shoemaker generates (TanStack Start and Effect UI) in place of Foldkit.
- Tests that model a Foldkit lock (`packages/cli/test/engine/plan.test.ts`, `config.test.ts`, `adopt/infer.test.ts`) use a current kind, and the `admin` and `edgehog` install tests drop `foldkit` from their list of packages that must not be pulled in.
- The README's Effect UI paragraph stops describing the Foldkit migration. `AGENTS.md` drops `foldkit` from the reference repos.
- Open changes and the roadmap stop calling a project "the Foldkit project". It becomes "the conversion project", and its adoptions wait for its port to Effect UI.

Kept, because they describe what happened or what someone else wrote: CHANGELOGs, archived changes, the vendored board web app (Alchemy's example, kept as upstream wrote it), and Maple's own stack in references.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `effect-ui-app`: the "Foldkit is retired" requirement is removed.
- `starter-files`: the kind-change requirement is replaced by one with the same behavior whose scenarios name current kinds, and the doctor scenario names current kinds.

## Impact

- **CLI**: `packages/cli/src/config/load.ts` (`RetiredAppKind`, `foldkitAppOf`), `packages/cli/src/adopt/infer.ts`, and the tests above.
- **Docs**: `README.md`, `AGENTS.md`, and the Purpose line of `openspec/specs/effect-ui-app/spec.md` at archive.
- **Planning**: `openspec/ROADMAP.md`, `add-admin-core`, `add-error-tracking`.
- **Other repos**: two repos still have a `foldkit` app. They port by the steps already in the changelog before taking this release; until then their pinned shoemaker keeps working.
