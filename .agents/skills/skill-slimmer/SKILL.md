---
name: skill-slimmer
description: Slim a skill into a single prompt for an expert agent.
---

Write the skill as if I were prompting the agent directly. Describe the workflow
to carry out and the broad goal. Assume the agent is highly intelligent and knows
more than we do. Trust it to extrapolate, apply common sense and decide for itself
which steps to take and what to focus on.

Keep the full skill and create or update its `-slim` sibling, marking the full
skill user-invoked only (`disable-model-invocation: true` and `agents/openai.yaml`
`allow_implicit_invocation: false`). If I name a `-slim` skill, shorten it in
place. Match the front matter name to the folder. Keep only `SKILL.md` inside.
You may reference other skills or repo files.

Unless I specify otherwise, use at most 1,300 characters or half the source
`SKILL.md` length rounded down, whichever is smaller. Include front matter and
newlines. Verify and report both counts.
