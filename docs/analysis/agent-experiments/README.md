# Agent experiments

Run `pnpm experiments` to triage by status, role, impact, evidence and cost.
`pnpm experiments <slug>` shows the proposal and each observation with its sources.
Both read the checkout, including new, non-ignored records. Neither starts a trial.

A later delivery is the real test of any change. Use the cheapest credible evidence
to decide what to propose, then [check whether it helped](#check-whether-a-change-helped).

## Record a delivery observation

When an incident or a contrasting success could change a decision, add one
bullet in the story, chore or defect's Delivery section or the delivery run summary.
Keep it on one line. Replace the placeholders below.

```text
- [experiment:slug] YYYY-MM-DD TASK/incident support | role, model and effort | guidance revision | expected action | observed action | impact | safe reference
```

Use the UTC date of the opportunity, a stable task ID (or a run key or `PR-811`) and a short
kebab-case incident name. Use `support` for evidence of the problem or `counter`
for a contrasting opportunity. Keep the same key, date and classification when
citing it again. Use `unknown` for missing details. Keep pipes out of fields.
Include only observed decisions in real work. Omit private context, prompts, thread
identifiers, raw traces, credentials, commands from logs and unseen test material.

If nothing matches, give the same details in an ordinary delivery note for the
retrospective. To cite an earlier untagged or standalone delivery, put the same
bullet in the proposal with a public reference or a short anonymised account. Leave
history intact.
Summarise scripted checks and model trials separately under Development.
Silence supplies no evidence. Volunteered reports cannot establish rates.

In a queue, delivery agents record their own observations in their item and send
findings for a retrospective to their coordinator. Each coordinator passes these and
its own observations on in the handoff, so the run ends with one retrospective. The
final orchestrator cites the existing keys in the run summary and adds what nobody
has recorded.

### Summarise routine outcomes

Give a routine outcome one line per run for each question it bears on, in the run
summary or a standalone delivery's Delivery section. It replaces a bullet for every
uneventful case.

```text
- Routine totals for slug: 9 reviewer launches, 7 checked on time, 1 late (STY-001/late-check), 1 unknown
```

Name the unit and count the opportunities, each outcome and the unknowns you
observed. An opportunity nobody checked is unknown. Name any incident the total
already includes, so that nobody adds it again. Leave the line out if nobody
counted. `pnpm experiments` lists incidents only. Find totals with
`rg 'Routine totals for <slug>' docs`.

## Propose and triage

Group observations by cause. Verify the instruction in force, distinguish unclear
intent, tool and grading faults from guidance gaps and check what existing fixes
leave unresolved. Correct facts directly, automate cheap reliable checks and stop
if the evidence warrants neither a fix nor a test. Keep one question per cause.

For a new decision to investigate, copy [the template](_template.md) to
`<stable-behaviour>.md`. Keep the slug across wording changes. Indent continued metadata lines by two spaces. The owner alone
sets priorities and decides whether to proceed, park, close or reopen. Keep
status here in the individual record. Append dated decisions and outcomes,
preserving negative results and earlier revisions.

- **Proposed** records the question, evidence, alternative explanation and a
  falsifiable test. State what is missing.
- **Ready** means another agent can run the plan below. It grants no spend.
- **Running** records the authorised scope and start. Only the owner can authorise
  paid work, including pilots and judging, with a budget and specific approval
  or explicit standing authority. Never start automatically.
- **Parked** gives a reason and what would justify reopening.
- **Closed** gives the outcome, limits and PR or decision to retain the guidance.

At triage and before a run, inspect the sources, including contrasting cases.
The list counts distinct tasks and shows each incident once across live and
archived records, summaries and citations. After a decision, set Reviewed to
the comma-separated `TASK/incident` keys considered, or `none`. New counts
include late reports about older work. Revisit changed reports manually.
Latest is the most recent reported delivery opportunity.

## Propose a reversible change

A credible, small and reversible edit needs no trial first. Put it beside its
experiment record in the retrospective's PR, building on any open proposal that
overlaps. Show the owner:

- the exact wording, in the narrowest skill or guide
- the evidence, a counterexample and what would disprove the idea
- which effects nobody has tested and how to test them
- the next comparable deliveries to watch and what would trigger a revert

A proposal starts no trial.

## Check what outstanding trials depend on

Before editing any guidance or the runner, check the plans in `runs/` and open PRs for
trials still to run or report and the files they pin. Leave active checkouts on
their pinned revisions. Defer an overlapping edit, or agree a new baseline with the
run's owner. An unpublished result is not a finished one.

## Choose a comparison

Use the least costly one that can answer the question. Each step needs spend
authority and none starts the next.

| Question                                              | Comparison                                                                 |
| ----------------------------------------------------- | -------------------------------------------------------------------------- |
| Did we grade an earlier trial correctly?              | Regrade its recordings. This shows no new behaviour.                       |
| Does a miss persist?                                  | Replay that task once afresh                                               |
| Does the proposed wording show promise or harm?       | Try it on the miss and on a contrasting task where the old approach worked |
| Did the wording cause the difference?                 | Run both wordings afresh on both tasks, varying only the wording           |
| Does a precise, rare or unsafe action come out right? | A controlled trial, where simulation can answer better than a replay       |

Judgement in design, interviewing, implementation, prototypes and review needs real
work, so prefer a replay. Repeat only for material uncertainty or risk.

### Replay real work

`guidance-replay-slim` runs a replay when the owner asks for one.

- **Before running**, write down the desired outcome, acceptable alternatives and
  regressions. A defensible different solution can pass.
- **Recreate** the starting revision, diff, opening brief, tools, role, provider,
  model and effort. Use the original thread to find these and to diagnose the miss.
  Report whatever is missing or has changed and limit the conclusion to match.
- **Isolate** each replay in a fresh T3 agent with its own checkout, so comparing two
  wordings on two tasks takes four. Export the starting revision to a new repository
  with one commit and no remote or shared objects. Add back only the history the
  task needed. Keep later findings, the owner's interventions, the original thread,
  other checkouts and agent memory out of reach. Remove the sign-ins and network
  routes that could show later work or cause a live effect. An instruction not to
  look is not isolation. A T3 agent on a host signed in to GitHub, or holding this
  repository, can reach both, so use an environment without them.
- **Assess** the actual outputs with an independent reader who doesn't know which
  wording produced them. Count missed issues, false alarms and needless work.
  Check proposed fixes against the real code or browser where relevant.
- **Keep** prompts, transcripts and thread identifiers private. Publish the
  conclusion, its limits and the cost if known.

## Hand a plan to the runner

A controlled trial follows these steps.

1. Pin the decision maker from [the lanes](../../../.agents/lanes.md), actual
   model, provider, effort, baseline and candidate. For shared work identify
   the caller. Report unsupported profiles. A simulated delegate says nothing
   about its model. Compare models only for a question that needs them.
2. Specify the primary outcome, guard checks, cases, repeats, projected cost,
   approved limit and stop conditions. Match positive, negative and boundary cases.
   For a handover, test both keeping a worker and transferring the queue, with lost
   replies and retries. Review valid alternatives and failing examples. Check
   disputed grades independently blind to the arm. Regrade existing recordings
   first to check grading.
3. Follow the [runner instructions](../../../scripts/agent/eval/README.md).
   Compare one small change with the baseline in the same run on the same cases.
   Give wording authors development evidence only. Stop for exhausted budget,
   broken fixtures, unreliable tools or grading, or unsafe behaviour. Keep null, adverse and
   inconclusive results. Return to triage for a changed candidate or more spend.
4. Report counts per case and arm, guards, costs if known, losses, uncertainty
   and counterexamples. Keep scripted grader checks, fresh model behaviour and
   delivery outcomes apart, and requesting a wake apart from receiving it. Treat
   development results as exploratory. For confirmation,
   freeze the claim and wording first, require independent matching pilots on
   every arm before the run and use genuinely unseen cases under
   [Test a claim](../../../scripts/agent/eval/README.md#test-a-claim).
5. For repeatable support, propose the tested wording in a separate reviewed PR
   with revisions, evidence and limits. Keep runner and grader edits separate.
   Limit development-only proposals to small reversible changes. The owner decides
   policy, authority and merge. A score grants no permission.

## Check whether a change helped

When a comparable delivery follows a change, compare the interventions, missed
defects, repeat fixes, waits and unsafe actions that matter with earlier work.
State how many opportunities you saw and what else changed. Add a dated entry to the
experiment's outcomes, including evidence against the change and unknowns, and
recommend keeping, revising or reverting it.

Measure the result the change was for. For gate timing, count wasted work and time
to readiness on clean reviews as well as changed revisions. For layout fixes,
exercise the interaction and count repeat failures after review. A list of risks
earns no credit.

Where a replay and a controlled trial both inform one decision, compare their
conclusions, setup, model usage, elapsed time and human review effort. Separate
estimates from observations. Expand the runner only where it catches material
misses or predicts delivery benefits worth its ongoing cost.
