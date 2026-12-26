# Choose a change's reviews

Get two independent Correctness reviews and, beyond docs, separate Quality and Bloat
ones.

Add Security when a change touches, or records a decision on:

- sign-in, sessions, tokens, secrets, permissions or tenant access;
- an API endpoint, database grant or policy, or other untrusted input;
- browser protections or personal data in logs;
- infrastructure, what CI or a deploy runs and its permissions, or a new runtime
  dependency;
- agents' hooks or permissions, reviewers' independence or read-only limits, or the
  rules for watching or merging.

Tuning a CI timeout or cache, or rewording but not changing an agent rule, doesn't
count.

Small changes (lines added or removed) need only:

- **Documentation, under 60 lines, no new decision**: one Correctness review, no recheck.
- **Code fix, under 100 lines of product code**: Correctness by reviewer B and
  Quality, so two models read it.

Never cut reviews of a change that needs Security; touches a migration, CI or a
dependency; edits an ADR, threat model or agent guide (`AGENTS.md`, `CLAUDE.md`,
`.agents/`, `.claude/`, `docs/operations/`, `apps/typescript-react-conventions.md`);
or outgrows its limit.

Tell reviewers and the PR which reviews you cut, or if you skipped Security as tuning
or rewording.
