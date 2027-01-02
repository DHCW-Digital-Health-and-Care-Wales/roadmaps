---
name: guidance-replay-slim
description: Replay a real T3 task with fresh agents to test a proposed change to agent guidance.
disable-model-invocation: true
---

Test the change I propose on the task in the T3 thread I name. Reconstruct the task
as it stood at the decision in question and follow _Choose a comparison_ and _Replay
real work_ in `docs/analysis/agent-experiments/README.md`.

Show me the comparison you chose, what you can't recover and the likely cost. Start
each step only with spend I've authorised.

Run each replay with a fresh T3 agent. Later answers, remote history and live side
effects must be out of its reach, not just ruled out in its brief. If you can't
arrange that, stop and tell me what it could reach.

Then tell me what changed, the limits, the cost when known and whether you'd adopt,
revise, drop or test the change further. Keep the thread, prompts and transcripts
private. Leave the live guidance and the experiment's status to me.
