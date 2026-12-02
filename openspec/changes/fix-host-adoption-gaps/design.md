# Design

## Context

See proposal.md, Why. All three gaps are in what sync generates for an alchemy repo. Generation is a pure function of `shoemaker.config.ts`, and `package.json` is merged into the file on disk key by key.

## Decisions

1. **Sync reads the repo's manifests and passes their dependency names to generation.** The Alchemy packages among them join the generated catalog, and the overrides follow from the catalog. Generation stays pure: its input grows by one list. `versionOf` answers any Alchemy name with the pinned commit's build. pkg.alchemy.run builds every package at each commit (checked for `domain`, `sql`, `git`, `better-auth` and two `@distilled.cloud` SDKs at `970583f`). Rejected: overriding a fixed list of every Alchemy package. Most would be noise in a repo's `package.json`, and the list would drift.
2. **The profile goes on the scripts, not in an env file.** Alchemy takes `ALCHEMY_PROFILE` only from `--profile` or the real shell while a stack declares `secrets`, so no `.env` file can set it, varlock's or alchemy's own. `infra.profile` adds `--profile` to the workstation scripts. CI's commands are built separately and never name one, because CI has no profiles. Rejected: wrapping the scripts in `varlock run` again. 0.2.13 removed that on purpose, so the stacks read Infisical themselves.
3. **`infra.ci` stands apart from `ci`.** The credentials stack needs only a GitHub repository. The deploy workflow runs on the setup action that `ci: 'github'` writes, so it keeps that condition. A repo with its own CI writes its own deploy job against the same secrets.
4. **The credentials stack owns the `/ci` folder.** `Infisical.Folder` joins `Infisical.Project` in `shoemaker-alchemy`, written as upstream would write it. Its `secretPath` attribute is each secret's `path`, so alchemy writes the secrets after the folder exists. A name change renames the folder in place, keeping what is in it; project, environment or parent path replace it. Folders carry no tags, so one already at the path needs `--adopt`, as a hand-made project does. A repo whose project is a hand-made UUID now installs `shoemaker-alchemy` too, for the folder alone.

## Risks / Trade-offs

- A dependency the repo removes leaves its catalog and override entries behind, because the merge never deletes keys. That matches how the rest of `package.json` behaves today.
- The version updater checks builds only for the names `versions.ts` pins. A repo-added package relies on pkg.alchemy.run building every package at each commit.
