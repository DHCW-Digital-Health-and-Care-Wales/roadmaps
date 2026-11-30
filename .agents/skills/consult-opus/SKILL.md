---
name: consult-opus
description: Consult an independent Claude Opus subagent on open questions, options or a plan, then re-ask the user noting where Opus agreed or proposed a different option. Use when the user asks to "consult Opus", requests an Opus view on a grilling round or decision set, or wants an idiomatic second opinion before deciding.
---

# Consult Opus

Get an independent, codebase-grounded second opinion from Claude Opus on a set of open
questions or design options, verify its factual claims, then re-ask the user with the
combined view. Focus on idiomatic standard approaches, clean and secure code, and
avoiding awkward workarounds or unnecessary custom layers.

## 1. Check capability and assemble the brief

Inspect the runtime's available providers and models and select the latest available
Claude Opus model (passing an explicit effort setting when the user asks for one). If no
Claude Opus model is available, report that and stop rather than substituting another
model.

Gather the current numbered questions and options (marking which option is currently
recommended), any already-settled prerequisite decisions, the user's stated priorities,
and the relevant codebase or documentation paths to inspect. Omit your own intermediate
reasoning so the consultation stays independent.

Completion: a confirmed Opus model identifier and a self-contained brief covering every
open item.

## 2. Dispatch a fresh read-only Opus subagent

Start one fresh subagent on the selected Opus model through the runtime's delegation
tool, sharing the current checkout read-only. Include the shared-checkout constraint in
full: leave `HEAD`, the branch, the index, the stash and all files as found; read other
revisions only with `git show` or `git diff`; never edit files, switch branches, commit
or write report files; return the complete view as its final message.

Ask Opus, for each numbered item, to:

- state **Agree** with the current recommendation or **Prefer a different option**
  (naming an existing option or proposing a cleaner idiomatic alternative);
- justify its choice concisely against the actual codebase, framework conventions and
  security boundaries, calling out awkward workarounds or unnecessary custom code;
- flag subtle pitfalls, edge cases or missing angles.

When delegation is asynchronous, yield until completion rather than polling. Leave the
checkout's files unchanged until the subagent finishes.

Completion: Opus's complete item-by-item verdict returned.

## 3. Fact-check and synthesise

Before adopting any new factual claim Opus makes about the codebase, installed packages,
framework defaults or configuration, verify it directly against the source.

For each item, decide whether to keep the original recommendation, tighten it with
Opus's refinements, or adopt Opus's alternative. Stay native to the framework and
existing repository patterns rather than adding custom layers for corner cases.

Completion: every new factual claim verified and an updated recommendation settled for
each item.

## 4. Re-ask the user

Present the updated numbered round to the user in plain chat text (never a structured
question tool):

- link the Opus consultation thread verbatim when the runtime provides a link;
- on each numbered item, state clearly whether Opus **agreed** (noting adopted
  refinements) or **preferred a different option** (and why);
- put the updated `(Recommended)` option first with a concise trade-off per option and a
  short user-impact example where behaviour changes;
- word the round so replying "yes" accepts all `(Recommended)` options.

Wait for the user's answers before acting or advancing to the next round.
