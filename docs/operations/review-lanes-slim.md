# Choose a change's reviews

Get two independent Correctness reviews and, beyond documentation, separate Quality and
Bloat reviews.

Add Security when the change touches, or records a decision on:

- sign-in, sessions, tokens, secrets, permissions or tenant access;
- an API endpoint, a database grant or policy, or other untrusted input;
- browser protections, or personal data in logs;
- infrastructure, what CI or a deploy runs and its permissions, or a new runtime
  dependency;
- agents' hooks or permissions, reviewers' independence or read-only limits, or the
  rules for watching or merging.

Tuning CI doesn't count, nor does rewording that changes no rule.

A small change, counting added plus removed lines, needs only:

- **Documentation, under 60 lines, no new decision**: one Correctness review, no recheck.
- **A code fix, under 100 lines of product code**: Correctness by reviewer B and
  Quality, so two models read it.

Never cut the reviews of a change that needs Security; touches a migration,
infrastructure, CI or a dependency; edits an ADR, threat model or agent instructions
(`AGENTS.md`, `.agents/`, `.claude/`, `docs/operations/`); or outgrows its limit.

Say in the briefs and the PR when you cut reviews, or skipped Security for rewording,
so a reviewer can object.
