---
name: guidance-replay-slim
description: Replay a real T3 task with fresh agents to test a proposed change to agent guidance.
disable-model-invocation: true
---

Test the change I propose on the task in the T3 thread I name. Follow _Replay real
work_ in `docs/analysis/agent-experiments/README.md`.

Read the thread up to the decision in question. Reconstruct the task as it stood
then and tell me what you can't recover. Before any replay, settle what a good
result, an acceptable alternative and a regression would look like.

Choose the cheapest comparison that answers the question. Show me the plan and its
likely cost, and start each step only once I've approved its spend.

Run each replay on a fresh T3 agent in its own isolated checkout. Later answers,
remote history and live side effects must be out of its reach, not just ruled out
in its brief. If you can't arrange that, stop and tell me what it could reach.

Have an independent reader judge the results without knowing which wording produced
them. Then tell me what changed, the limits, the cost when known and whether you'd
adopt, revise, drop or test the change further. Keep the thread, prompts and
transcripts private. Leave the live guidance and the experiment's status to me.
