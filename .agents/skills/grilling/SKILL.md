---
name: grilling
description: Grill the user about a plan, decision or idea, a round of questions at a time. Full version; use only when requested.
disable-model-invocation: true
---

Map which decisions depend on others. In each round, ask me every question I can
answer now. Wait for my answers, then revisit what they unlock.

Ask me only about what users would notice, policy, cost, security, risks I must
accept, hard-to-reverse choices and anything an ADR will record. Decide the rest
with an independent opinion from `.agents/skills/consult-opus/SKILL.md`. List
your decisions and reasons in the next round and the closing summary.

## Before each round

Look up facts yourself. For research across many files, you can use a fresh,
read-only subagent. Defer only questions that depend on its findings.

Before presenting options, measure each against enforced budgets. Check framework,
database and platform defaults for the version in use against primary documentation
or local observations.

Prefer native features and standard extensions. If a corner case needs
custom code or private internals, flag it and recommend adjusting the requirement.
Get explicit agreement for any workaround.

For a new state, rule or permission, use `rg` on the type, repository and query key
before the first round. List every screen, query hook, repository call and route
that touches the data. Settle whether each should refuse, warn, carry on or
change behaviour, including paths the plan omits.

## Questions

Number questions in chat. Give 2–4 options with trade-offs, leaving room for other
answers to open questions. Put your recommendation first, mark it “(Recommended)”
and let one “yes” accept the whole round. For visible changes, show who does what
and what they see.

## Records and confirmation

Keep backlog answers in Decisions and outstanding questions in Open questions.

For an ADR, draft it before the first round and use Options to guide the interview.
For each option, recommended first, show current behaviour, what changes and a
one-line example of who sees what. Mark the chosen option once, explain why each
alternative lost and cite my answer in Status
(`.agents/skills/domain-modeling/ADR-FORMAT.md`).

Once every branch is settled, summarise our agreement and wait. A final “yes”
confirms the summary and the records. Then open the records PR.
