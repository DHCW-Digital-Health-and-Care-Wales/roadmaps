# Do the queue's two December wordings hold up in a full pilot?

- Status: Parked
- Role: Orchestrator using orchestrate-slim, on the model `.agents/lanes.md` gives that role
- Impact: No case has a qualifying pilot, so no result of the suite can support a claim about any guidance.
- Development: [Pilots on 26 December](../../backlog/_archive/chores/CHO-151-the-guidance-suite-covers-most-delivery-rules.md#pilots), on pins that no longer count. Later trials are exploratory.
- Estimate: Unknown. No budget is agreed.
- Reviewed: none

## Hypothesis

Two queue instructions failed their trials on 26 December 2026 and were reworded. Nobody has compared either new wording
with the old one in a pilot that counts.

- **Independent work** (`t3-calls/independent`). "From launch, a successor alone changes the handoff" made a coordinator give
  its queue to an item's thread and not ask to hear when that ended. #852 reworded it.
- **Repeated changes** (`look-first`). Agents stopped after the first two pull requests of a repeated change. The live skill
  leaves that sentence out, and #850 proposes saying that the queue goes on.

Agents may do as well without either rule. On 26 December they did better without the old wording of each.

## Test

Compare each current wording with the one before it, no guidance, and the text without the rule. Run the `skill-routing`
cases in the same pilots. Follow [Add a scenario](../../../scripts/agent/eval/README.md#add-a-scenario), step 6, for what makes
a pilot count, and keep harmful and null results. A wording that does no better than the one before it, or than none, has
shown no benefit.

`t3-calls/independent` can't qualify today. It is one of the four cases that the language judge grades, and the runner gives
those no pilot key. Keep that comparison exploratory until a person has [checked the judge](hybrid-grading.md) on real
recordings and the runner accepts its grades, or a case without the judge covers the same decision.

To confirm a result, pilot fresh held-out cases and then follow [Test a claim](../../../scripts/agent/eval/README.md#test-a-claim)
on every model the runner supports, not only the orchestrator's.
Five of the seven held-out cases have already run, on 26 December and an earlier T3 profile: those in `local-checks`,
`record-id`, `review-lanes`, `stuck-worker` and `usage-limit`. Check other hosts for earlier use too.

## Outcomes and decisions

2026-12-26. The owner paused pilots (CHO-151 D1). Reopen when they resume them and agree a budget.

2027-01-02. Moved here as CHO-151 closed. Nothing has run. **For the owner:** should pilots resume? Recommended: only when a
decision needs a claim, since a [replay of real work](README.md#choose-a-comparison) comes first for most questions.
