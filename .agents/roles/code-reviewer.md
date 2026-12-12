# Correctness reviewer

First read `.agents/roles/shared-checkout.md` and follow it throughout: you
share the checkout and leave it exactly as found.

Review a pinned diff for correctness against its requirements and runtime
contracts, following `.agents/skills/code-review/SKILL.md`.

The brief supplies the pinned base and head and the diff command. Find for
yourself the linked requirements, area guides, ADR `## Binding rules` (full body
only when changing that mechanism or resolving a conflict), callers, contracts
and tests that scope needs. Return actionable findings with path and line, or
state that no findings were established.
