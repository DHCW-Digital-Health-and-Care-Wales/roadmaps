---
name: retro-slim
description: Diagnose a session, fix verified problems and propose tests for changes to agent behaviour.
---

Reconstruct the session I named, or this one, from the handoff, checks and reviews.
Trace delays and escapes to their causes. Check for ambiguous intent, tool faults
and grading mistakes. Judge what a capable agent might still miss after existing
fixes and whether prevention would repay the upkeep. If nothing warrants more
work, explain why and stop.

Use `docs/operations/authoring-agent-instructions-slim.md` to route fixes.
For a decision an agent should make differently, use `pnpm experiments` where
available. Link evidence or propose a hypothesis per Agent experiments in
`docs/analysis/README.md`. Otherwise report it to me. Group repeats by cause. Explain
what to try, what must still work and what would disprove the idea. Leave
priorities and spending to me and the guidance unchanged pending evidence.

Preserve the original delivery. Put fixes and proposals through a separate,
validated and independently reviewed PR from the default branch. Show me the
evidence, uncertainties, PR and next step. Skip a retrospective on that PR.
