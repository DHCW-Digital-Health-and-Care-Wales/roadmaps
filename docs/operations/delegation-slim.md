# Delegate work and independent reviews

Give each worker an outcome, context and scope. Use `.agents/lanes.md` for
roles, models and the start check. Name the slim skill or guide in every brief,
handoff and recheck. Keep one writer per file and a shared handoff for successor
sessions.

Give fresh, read-only reviewers requirements, evidence, fixed base and head, and
`scripts/agent/review-checkout.sh <head>`'s copy. Fix findings as reports arrive;
`--remove` it after the last, before Round 2. Get two independent Correctness
reviews, separate Quality and Bloat beyond docs, and Security when relevant.

Cap each reviewer at **two rounds**. Run Round 2 (one fresh recheck) only if
that reviewer raised a finding above P3. For Bloat, run it only if cuts it raised
above P3 were applied, or rework added modules or test suites.

If a fix changes runtime behaviour, add **one final fresh pass** over the whole
diff in the owning lane, plus Security if a security control changed. Allow
one recheck per pass on the same terms.

After the cap, triage remaining findings on the evidence, with no review past that
final pass. Fix an in-scope, easy-to-undo P1 and bring me any other; fix a lesser
finding only if cheap and local, else decline with a reason.

A failed review or an unread part of the diff is not a pass: give it to a fresh
reviewer in the same round. If none can, make the PR a draft.

When you're woken without a result, read the status of every worker you still wait
for before ending the turn, and message any that stopped short to continue. One waiting
on its own workers hasn't stopped. Replace a worker only once its status shows it has
stopped with no run pending, or you've cancelled it: one that reports a failure can
resume by itself, leaving two writers in one checkout.

Have each worker return the outcome, evidence and open questions. Delivery agents
hand the PR and its status back to the coordinating session, which follows CI and
babysits or merges if I asked.
