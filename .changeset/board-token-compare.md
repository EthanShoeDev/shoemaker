---
'shoemaker-board': patch
---

The board compares its token with Effect's `Mac.timingSafeEqual` instead of its
own constant-time comparison.
