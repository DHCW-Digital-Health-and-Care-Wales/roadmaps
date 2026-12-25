# Delegate work and independent reviews

Give each worker an outcome, context and scope. Use `.agents/lanes.md` for roles
and models. Name the slim skill or guide in every brief and handoff, including
rechecks. Keep one writer per file and a shared handoff for successor sessions.

Get the reviews `docs/operations/review-lanes-slim.md` sets. Give fresh, read-only
reviewers the requirements, evidence and same fixed base and head, to read in the
copy `scripts/agent/review-checkout.sh <head>` makes. Fix findings as each report
arrives. After the last, remove the copy (`--remove <head>`) and start any Round 2.

Cap each reviewer at **two rounds**. Run Round 2 (one fresh recheck) only if
that reviewer raised a finding above P3/nit in Round 1. For Bloat, run it only
if cuts it raised above P3 were applied, or rework added new modules or test
suites.

If a fix changes runtime behaviour, add **one final fresh pass** over the whole
diff in the owning lane, plus Security if a security control changed. Allow
one recheck per pass on the same terms.

After the cap, triage remaining findings on the evidence, with no more review than that
final pass. Fix a P1 that is in scope and easy to undo, and bring me any other. Fix a
lesser finding only if that is cheap and local; otherwise decline it with a reason.

A failed review or an unread part of the diff is not a pass: give it to a fresh
reviewer in the same round. If none can take it, make the PR a draft.

When you're woken without a result, read the status of every worker you still wait
for before ending the turn, and message any that stopped short to continue. One waiting
on its own workers hasn't stopped. Replace a worker only once its status shows it has
stopped with no run pending, or you've cancelled it: one that reports a failure can
resume by itself, leaving two writers in one checkout.

Have each worker return the outcome, evidence and open questions. Delivery agents
hand the PR and its current status back to the coordinating session, which owns any
monitoring or merge I requested.
