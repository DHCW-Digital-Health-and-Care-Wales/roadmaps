---
name: codebase-design-slim
description: Design deep modules and compare possible interfaces. Use only when the slim version is requested.
---

Help me design this code so a small interface gives callers a lot of useful behaviour.
Treat everything callers have to know as part of the interface. Look at how the code
is used, changed and tested to find the natural seam for each module.

Compare plausible designs using real callers. Show me what each would hide, what its
adapters would do and how we'd test the behaviour through the interface. Recommend the
design that makes the work simplest for callers and keeps future changes local. Say
when the existing design already does that well.
