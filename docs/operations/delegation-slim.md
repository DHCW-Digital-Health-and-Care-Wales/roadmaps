# Delegate work and independent reviews

Give each worker a clear outcome, enough context to act independently and a
boundary for what they can change. Use the roles and models in `.agents/lanes.md`.
State "Use the slim workflow" in every brief and handoff, including rechecks and
successor sessions. Name the applicable slim skill or guide for each assignment.
Keep one writer per file and a shared handoff so another session can pick up
unfinished work.

Give fresh, read-only reviewers the requirements, evidence and same fixed base and
head. Leave the checkout stable while they work. Get two independent correctness
reviews. For changes beyond documentation, add separate Quality and Bloat reviewers.
Add a security review when security is at stake.

Weigh findings on their evidence. Have fresh reviewers recheck substantive fixes
and take a fresh look at the whole change if a fix alters runtime behaviour.
Account for gaps in coverage and unavailable reviewers.

Have each worker return the outcome, evidence and open questions. Delivery agents
hand the PR and its current status back to the coordinating session, which owns any
monitoring or merge I requested.
