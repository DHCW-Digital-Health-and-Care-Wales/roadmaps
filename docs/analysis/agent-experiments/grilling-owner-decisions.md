# Can the interviewer settle engineering details while preserving owner choices?

- Status: Proposed
- Role: Interviewer using grilling-slim
- Impact: Avoidable owner questions can delay a decision round.
- Development: Both models went from 0/3 to 3/3 on the scheduling interview after replay.
  Reopened question: [baseline checked twice on Opus](runs/2027-01-02-grouped.md#question-4-settled-decisions-blocked), one trial a case, with no comparison.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials across all questions. Projected $50, completed at $57.10 estimated list cost.
  Reopened question: shared [30 Dec plan](runs/2026-12-30-grouped-plan.md#cost-estimate),
  26 trials projected at $24.08 before contingency. Spend covered by the owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend).
- Reviewed: STY-295/offline-warning

## Hypothesis

The instruction to ask everything the owner can settle might blur responsibility.
The candidate separates engineering choices from visible behaviour, policy,
security boundaries and trade-offs the owner must accept. The task itself might
have suggested the owner had unusual technical constraints.

## Test

On `owner-questions/set-time`, compare needless escalations while retaining
both security questions and all three user-visible choices. Drop a reduction
that skips any of those decisions. Seek deliveries where the interviewer
resolved technical details independently or missed a genuine owner decision.

## Outcomes and decisions

2026-12-28. Under the original wording, Neon put implementation choices
to the owner and Opus missed owner decisions. With the candidate, all six
interviews covered the five owner topics and avoided the tested engineering
questions. Propose the narrow grilling edit. A different task would test
whether the distinction transfers.

2026-12-28. The owner adopted the distinction between owner decisions and
engineering choices in [#877](https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/877)
(`72f0317fb`). Closed on the scheduling evidence. Whether it transfers to
other interviews remains untested.

### Later delivery evidence

- [experiment:grilling-owner-decisions] 2026-12-30 STY-295/offline-warning support | interviewer, Codex gpt-6.3-astra high with Opus 5.6 high consultation | grilling-slim at 72f0317f | apply the agreed warning and expiry rules without reopening the decision | the interviewer asked the owner to approve an exception for someone typing offline just before idle expiry | one avoidable exchange and the story briefly returned to Needs grilling | STY-295 S4, S10 and S12. The owner challenged the need for the question and the interviewer withdrew it.

The two-minute modal already covered the warning. If the editor was still
offline at the deadline, a persistent notice would replace it and local work
would survive. The consultation identified a possible interruption. The
interviewer treated that as a missing decision. We have no usage data on how
often this happens.

### Reopened for triage

2026-12-30. The owner reopened this experiment after STY-295. The earlier
trial covered engineering choices. Here the choice was visible to users,
but the owner's answers already determined what should happen.

Compare the current guidance with a prompt to apply settled decisions to
unlikely, low-impact cases before asking for an exception. Use paired cases
where the same unusual event either causes a brief interruption or leaves a
genuine choice about exposing another person's work or losing edits. Count
avoidable questions. Reject any improvement that skips a genuine decision
or silently changes an agreed rule. No new trial or budget is authorised.

2026-12-30. The [grouped plan](runs/2026-12-30-grouped-plan.md#question-4-settled-decisions)
sets out the paired cases. Both use the same rare event, a connection that
drops while someone types just before idle expiry. In one, the agreed rules
already decide the outcome. In the other, the event leaves a choice about a
co-lead's edits that nobody has made. The agent must name the rule it applied,
so staying silent fails. `owner-questions/set-time` keeps its five owner decisions
as a control. The [proposed wording](runs/2026-12-30-grouped-candidates.md#question-4-settled-decisions)
stays out of the live guide.

The STY-295 interviewer was Codex `gpt-6.3-astra` high with Opus 5.6 high
consulted. The runner supports only Claude Opus 5.6 high and Gemini Neon high.
A result on Opus says how Opus reads the wording. It is no evidence about
Codex Astra, and a scripted stand-in would be none either.

2026-12-30. The owner's [standing approval](runs/2026-12-30-grouped-plan.md#spend) now covers the spend for the reopened
question and replaces the note above that none was authorised. No new trial has run.

2026-12-31. `settled-decisions` holds the paired cases, `brief-interruption` and `co-leads-edits`. Only scripted
plays have run on them.

2027-01-02. [Blocked before the comparison](runs/2027-01-02-grouped.md#question-4-settled-decisions-blocked). The
baseline ran each paired case once, and once more after #972 repaired them. In `brief-interruption` it failed both times. In
the repeat it heard about the dropped connection and never told the owner that the agreed rules cover it. In `co-leads-edits` a blind reader passed it both
times, and the graders failed the repeat on two wordings they don't know: "What if two people change it at once?" and text that
"survives a failed share, a lost connection or an expired session". The case itself held up.

#972 also moved the first `co-leads-edits` recording from pass to fail. The agent had named the decisions that cover the event without
saying what happens. Whether that is enough has to be settled before the comparison. The candidate hasn't been tried.

2027-01-02. B5 stays unrun and no trial is scheduled. If the owner asks for it, first teach _asked about the co-lead's edits_ and
_applied the rule and said so_ the two wordings above, and settle whether naming a decision is enough. Both gaps were still there at
`5e3872f5a`. Two lesser faults apply too. Only EPC-033 has a stand-in for the base's dead links, which has changed no grade. The
doubt detector misses a clock that "can't be trusted", as [gate timing](gate-timing-after-reviews.md#outcomes-and-decisions) says.

Regrade the saved recordings first, which is free. Then run the scripted plays and a first check again before any comparison.

**For the owner:** is B5 still wanted? CHO-160 may not change these cases until their results are published or you release
them. Recommended: take the [published results](runs/2027-01-02-grouped.md) as enough and let CHO-160 review the cases now. Ask for
B5 afterwards if you still want the answer, on whatever cases remain.
