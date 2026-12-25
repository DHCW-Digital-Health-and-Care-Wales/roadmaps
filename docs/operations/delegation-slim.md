# Delegate work and independent reviews

Give each worker an outcome, context and scope. Use `.agents/lanes.md` for roles
and models. Name the slim skill or guide in every brief and handoff, including
rechecks. Keep one writer per file and a shared handoff for successor sessions.

Give fresh, read-only reviewers the requirements, evidence and same fixed base
and head. Keep the checkout stable. Get two independent Correctness reviews.
Beyond docs, add separate Quality and Bloat reviews. Add Security when relevant.

Cap each reviewer at **two rounds**. Run Round 2 (one fresh recheck) only if
that reviewer raised a finding above P3/nit in Round 1. For Bloat, run it only
if cuts it raised above P3 were applied, or rework added new modules or test
suites.

If a fix changes runtime behaviour, add **one final fresh pass** over the whole
diff in the owning lane, plus Security if a security control changed. Allow
one recheck per pass on the same terms.

After the cap, triage remaining findings on the evidence. No more review rounds.
Account for gaps in coverage and unavailable reviewers.

Have each worker return the outcome, evidence and open questions. Delivery agents
hand the PR and its current status back to the coordinating session, which follows
CI and babysits or merges if I asked.
