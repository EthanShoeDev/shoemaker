---
'shoemaker-wiki': patch
---

Wiki site fixes:

- A heading that starts with a digit no longer blanks the page, and the
  contents list highlights the current section on every page.
- A link to a section of another page scrolls to that section.
- Search recovers from a failed load the next time it is opened. Results are no
  longer links, so they can't be opened in a new tab from the list.
- Copy buttons no longer break the page where the browser gives no clipboard
  access, such as plain http on a local network.
- Tabs can be moved between with the arrow keys.

`wiki check` rejects two tabs with the same label in one `Tabs`: rename one. It no longer
reads a code block in a list or a quote as prose, and gives the right line for a
problem in one.
