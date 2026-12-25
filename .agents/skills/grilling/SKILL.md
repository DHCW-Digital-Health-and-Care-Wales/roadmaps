---
name: grilling
description: Grill the user about a plan, decision or idea, a round of questions at a time. Full version; use only when requested.
disable-model-invocation: true
---

Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask every frontier question that is the user's in one round, then wait for the user's answers before the next round.

Ask each round as numbered chat questions, never through a structured question tool. Put each frontier question in its own numbered item with 2–4 options; for an open-ended question, offer the main candidate answers and leave room for another answer. Put your recommended answer first, mark it "(Recommended)", include the trade-off for each option, and word the round so "yes" accepts your recommendations.

When the answer changes what a user sees or does, include a short example scenario in the question that shows the impact: who does what, and what they now see.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), look it up yourself, or send a fresh read-only exploration subagent when finding it means reading across many files; don't ask the user for anything you could look up yourself. What an option costs against a limit a check enforces, such as a size or performance budget, is such a fact: measure it before the user chooses. So is what a framework, database or hosted platform does by default under an option, such as the rights it grants, the names it assigns or when it enforces a limit: read it in the primary documentation for the version in use, or observe it where that version runs locally, before you recommend the option. Don't block on a subagent: its running exploration is an unsettled prerequisite, so only the questions downstream of it wait for its report; ask the rest of the frontier now.

The user's _decisions_ are those about what users would notice, policy, cost, risk they must accept or what is hard to undo, with every security choice and anything an ADR will record: put each to them and wait. Settle the rest yourself with an independent Opus opinion (`.agents/skills/consult-opus/SKILL.md`), and list what you decided, with reasons, in the next round and the closing summary.

Stay within what the framework, library or a standard extension supports natively: when an option needs a custom layer or private internals for a corner case, call that out on the frontier and recommend adjusting the requirement to stay native, leaving a custom workaround as a rare, explicitly agreed exception.

The session is done when the frontier is empty: every branch of the design tree visited, nothing left silently assumed. Summarise it, then do not act on it until the user confirms you have reached a shared understanding. One yes covers the summary, the records and raising their PR.

When the plan is a backlog record, its template's Decisions and Open questions sections hold the answers and the questions still open.

When the plan is an ADR, draft it before the first round: its Options section is the grilling script. List each option with what the build does now, what choosing it adds, removes or moves, and a one-line example of who sees what, recommended first. Once the owner answers, mark the chosen option once, keep the others with the reason each lost, and cite the answer in Status (`.agents/skills/domain-modeling/ADR-FORMAT.md`).

## Impact on existing behaviour

When the plan adds a state, rule or permission to something that exists, put
this on the first frontier: list every existing screen, query hook,
repository call and route that touches the same data (`rg` the type, repository
and query key), and settle what the new rule means for each. A path the plan does not
mention is a question, not an assumption: refuse, warn, carry on or change it. Put it to
the user when the answer is theirs to give, and otherwise settle it as above. The session
is not done until every such path has an answer.
