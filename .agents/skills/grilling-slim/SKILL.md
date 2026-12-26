---
name: grilling-slim
description: Interview me in rounds to settle a design, decision or plan.
---

Look up the facts and map which decisions depend on others. In each round,
use `consult-opus-slim`, then ask me every question I can answer now. Wait for
my answers before tackling dependent questions.

Ask me only about what users would notice, policy, cost, security, risks I must
accept, hard-to-reverse choices and anything an ADR will record. Decide the rest
with Opus.

Compare every way we solve the same problem end to end, even where they share
code. Ignore rework effort and ask Opus to do the same. Recommend the best
approach and propose aligning implementations unless there's good reason to differ.

Number questions in chat. Use plain English, put your recommendation first and
illustrate the trade-offs with examples. Let one “yes” accept the whole round.

Update the record as we go. Once everything is settled, summarise our agreement,
list your own decisions and wait. A final “yes” confirms the summary and records
and authorises opening their PR.
