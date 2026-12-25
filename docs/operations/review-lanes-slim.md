# Choose a change's reviews

Get two independent Correctness reviews. For anything but documentation, add separate
Quality and Bloat reviews.

Add Security when the change touches, or records a decision on:

- sign-in, sessions, tokens, secrets, permissions or tenant access;
- an API endpoint, a database grant or policy, or other handling of untrusted input;
- browser protections, or personal data in logs;
- infrastructure, what CI or a deploy runs and its permissions, or a new dependency;
- agents' hooks, reviewers' independence, or the rules for merging.

Rewording that changes no rule doesn't count, nor does tuning CI.

A small change needs fewer. Count added plus removed lines:

- **Documentation or backlog, under 60 lines, recording no new decision**: one
  Correctness review and no recheck.
- **A code fix, under 100 lines of product code**: one Correctness review by
  reviewer B and one Quality review, so that two models read it.

Give the full set to any change that needs Security, that touches a migration,
infrastructure, CI or dependencies, or that edits an ADR, a threat model or an agent
guide, whatever its size, and to one that review fixes take past its limit.
