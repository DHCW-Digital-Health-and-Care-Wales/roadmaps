---
name: skill-slimmer
description: Slim a skill into a single prompt for an expert agent.
---

Write the skill as if I were prompting the agent directly. Describe the workflow
to carry out and the broad goal. Assume the agent is highly intelligent and knows
more than we do. Trust it to extrapolate, apply common sense and decide for itself
which steps to take and what to focus on.

Shorten a `-slim` skill in place. If I name a non-slim skill, replace it with a
single-file `-slim` skill (removing the old folder and updating any references)
unless I ask to keep both. Match the front matter name to the folder and keep
only `SKILL.md` inside. You may reference other skills or repo files.

Unless I specify otherwise, use at most 1,300 characters or half the source
`SKILL.md` length rounded down, whichever is smaller. Include front matter and
newlines. Verify and report both counts.
