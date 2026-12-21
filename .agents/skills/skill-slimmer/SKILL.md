---
name: skill-slimmer
description: Slim a skill into a single prompt for an expert agent.
---

Write as if I were asking an expert to do the work. Give the broad workflow and
outcome. Trust their judgement on steps and priorities.

Keep the full skill and create or update its `-slim` sibling. If I name a
`-slim` skill, shorten it in place. Match the front matter name to the folder.
Keep only `SKILL.md` inside. You may reference other skills or repo files.

Unless I specify otherwise, use at most 1,300 characters or half the source
`SKILL.md` length rounded down, whichever is smaller. Include front matter and
newlines. Verify and report both counts.
