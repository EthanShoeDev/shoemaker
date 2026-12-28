---
'shoemaker-wiki': patch
---

`shoemaker-wiki` needs `effect` 4.2.2, whose Markdown parser returns a page's
frontmatter already decoded. With an earlier `shoemaker-wiki`, `wiki check` on
`effect` 4.2.2 reports every page as missing its frontmatter: update both
together.
