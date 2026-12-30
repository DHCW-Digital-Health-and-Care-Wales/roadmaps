# Can the interviewer settle engineering details while preserving owner choices?

- Status: Proposed
- Role: Interviewer using grilling-slim
- Impact: Avoidable owner questions can delay a decision round.
- Development: Both models went from 0/3 to 3/3 on the scheduling interview after replay.
- Estimate: Shared [28 Dec bundle](runs/2026-12-28-grouped.md), 84 trials across all questions. Projected $50, completed at $57.10 estimated list cost.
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
