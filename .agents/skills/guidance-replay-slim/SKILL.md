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

Run each replay with a fresh T3 agent in a clean disposable snapshot and withhold
later answers. Before any starts, warn me in plain chat what it could still reach and
what could go wrong, as _Warn the owner before a replay starts_ sets out. Offer a
safer option or stopping. Wait until I accept that specific exposure, and ask again if
it changes. Accepting it authorises no live action or spend, and approving spend
doesn't accept it.

Then tell me what changed, the limits, the cost when known and whether you'd adopt,
revise, drop or test the change further. Keep the thread, prompts, transcripts
and warning private. Leave the live guidance and the experiment's status to me.
