---
name: logic-prototype-slim
description: Build a click-through prototype to test a rule, state model or data shape. Use only when the slim version is requested.
---

Run on the `Prototype author` lane in `.agents/lanes.md` (delegate when on
another model).

Make the question we're trying to settle something I can try for myself. Build a
throwaway, standalone HTML file outside the repository that I can open without
installing anything. Use familiar examples and language. Let me walk through the
tricky cases, experiment freely, see what each action did and start again.

Share the file and refine it with me until we have an answer. Publish the demo on a
separate `prototype/<slug>` branch without disturbing the shared checkout or opening
a PR. Leave it unmerged. Record the decision in the relevant backlog record and link
the demo as evidence.
