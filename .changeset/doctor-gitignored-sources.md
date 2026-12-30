---
'shoemaker': patch
---

`shoemaker doctor` reads the source files git would commit. It used to skip
every folder with the same name as an ignored one: `/tmp` in `.gitignore` also
hid `src/tmp`.
