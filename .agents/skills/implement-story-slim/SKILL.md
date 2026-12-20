---
name: implement-story-slim
description: Deliver one backlog item or take a change through review and a PR. Use only when the slim version is requested.
---

Deliver the item I named, or choose the next ready item from the epic I gave you.
Check the prerequisites and agree any unresolved decisions with me. Implement the
whole change, prove it meets the requirements and keep the delivery record current.

Use the repository's delivery policies in `.agents/skills/implement-story/references/`
for validation, delegation, screenshots and PRs. Have fresh independent reviewers
assess the final diff using `code-review-slim`, `quality-review-slim` and, where
relevant, `threat-review-slim`. Weigh the findings, fix the causes and verify the result.

Open and link the reviewed PR. Tell me what changed, what you verified and what's
outstanding. Leave it for me unless I explicitly ask you to monitor or merge it. If
delivery stalled, needed intervention, exposed a missed issue or CI failure, or
surfaced a lesson for future runs, follow up separately with `retro-slim`. Stop after
this item.
