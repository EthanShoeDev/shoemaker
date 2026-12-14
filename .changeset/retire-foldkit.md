---
'shoemaker': patch
---

A config with `kind: 'foldkit'` now fails like any other unknown app kind: `sync` and `doctor` stop with the config error that lists the kinds shoemaker generates, at `["apps"][<n>]["kind"]`, and write nothing. The dedicated `RetiredAppKind` error is gone, and `adopt` treats a Foldkit app as any framework it doesn't generate, leaving it out of the config it writes.

A repo with a Foldkit app ports it by the numbered steps under [0.2.14 in the CLI's changelog](https://github.com/EthanShoeDev/shoemaker/blob/main/packages/cli/CHANGELOG.md#0214) ("Drop the `foldkit` app kind"), from whichever 0.2.x it is on. Their step 2 sets the app's kind to `'effect-ui'` before step 3 runs `bunx shoemaker@latest sync`, so they work with this release too.
