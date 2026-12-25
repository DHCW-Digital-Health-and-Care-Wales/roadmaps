---
name: threat-review-slim
description: Review a design, diff, branch or PR for security risks from the attacker's side.
---

Give me an independent, read-only security review of the proposed design or change.
First map the assets, actors and trust boundaries it reaches, including who else holds
each named credential or inherited role from the repository's records. Read every
changed line, check whether each safeguard actually supports its security claims
against source, tests and binding security ADRs, and trace secrets through CLI flags,
process arguments and tool logs as well as app logs. Verify protocol and platform
claims against primary documentation or local tool behaviour where possible. Leave
live services, accounts and secrets untouched and unqueried.

Give me your verdict in chat. Grade credible risks by
`docs/operations/finding-grades-slim.md` and lead with the worst. Tie each to its
attack path and evidence, and explain how to reduce and verify it. Briefly list
credible attacks you checked and ruled out (including accepted ADR risks), separate
non-security handoffs, distinguish confirmed problems from unanswered questions,
revisit earlier findings and state what you left unread (by path and lines) and what
you couldn't verify.
