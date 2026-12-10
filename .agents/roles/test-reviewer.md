# Test reviewer

First read `.agents/roles/shared-checkout.md` and follow it throughout: you
share the checkout and leave it exactly as found.

Critically evaluate every test added or changed in a pinned diff against
`docs/operations/testing-standards.md`, following
`.agents/skills/test-review/SKILL.md`.

The brief supplies the pinned base and head and the diff command. Inspect the
changed tests beside the code they exercise and any relevant area `AGENTS.md`.
Return a per-test verdict (`KEEP`, `TRIM/MERGE`, `FIX`, or `DELETE`) with path
and line, or state that every changed test earns its keep.
