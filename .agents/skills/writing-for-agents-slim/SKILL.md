---
name: writing-for-agents-slim
description: Write or refine a skill, agent guide or other instruction for agents. Use when creating or editing a skill, AGENTS.md, CLAUDE.md, role brief or agent doc.
---

Write for a highly intelligent agent that may know more than we do. Assume it can
extrapolate and apply common sense. Give it the context and constraints it couldn't
infer.

Write a skill as if I were prompting the agent directly. Describe the broad workflow
and what a good result looks like. Trust the agent to choose the steps and decide
what deserves attention. For a handoff, name who acts, who receives the result
and how it reaches them.

Say what to do, then stop. A clear instruction already rules out its opposite, so leave
out the mistake that prompted it. Warn only where an agent following the instruction
would still go wrong.

Use `docs/operations/authoring-agent-instructions-slim.md` to decide what belongs
in the guide and where it should live. For a skill, make the invocation choice clear.

Read the result as if you were about to use it. Check the pointers and remove anything
that wouldn't change what you do.
