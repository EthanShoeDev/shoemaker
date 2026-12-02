---
'shoemaker-alchemy': patch
---

New package: `shoemaker-alchemy`, Alchemy resources upstream doesn't ship
yet, each written as upstream would and deleted once it does. First:
`Infisical.Project` from `shoemaker-alchemy/infisical`
([alchemy-run/alchemy#2206](https://github.com/alchemy-run/alchemy/issues/2206)),
so a stack can create the Infisical project the others read their secrets
from. Nothing changes for existing repos.
