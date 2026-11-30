---
name: consult-opus
description: Get an independent Claude Opus view on open decisions. Use when the user asks to "consult Opus", or for an Opus view on questions, options or a plan.
---

# Consult Opus

## 1. Check capability and assemble the brief

Inspect the runtime's available providers and models and select the latest available
Claude Opus model (passing an explicit effort setting when the user asks for one). If no
Claude Opus model is available, or the runtime cannot delegate to it, report that and
stop; reviewing the options yourself is not an Opus view.

Gather the numbered questions and options (marking each current recommendation), any
already-settled prerequisite decisions, the user's stated priorities and the relevant
codebase or documentation paths to inspect. For a plan or bare decision without options
yet, frame each open choice as a numbered item with options first. Omit your own
intermediate reasoning so the consultation stays independent.

Completion: a confirmed Opus model identifier and a self-contained brief covering every
open item.

## 2. Dispatch a fresh read-only Opus subagent

Start one fresh read-only subagent on the selected Opus model through the runtime's
delegation tool. Brief it by the _Worker contract_ in
`.agents/skills/implement-story/references/delegation.md` (carrying its shared-checkout
constraint in full) and follow its _Dispatch and completion_, asking for the complete
view as the subagent's final message.

Ask Opus, for each numbered item, to:

- evaluate the options against the actual codebase, framework conventions and security
  boundaries, focusing on idiomatic standard approaches, clean and secure code, and
  avoiding awkward workarounds or unnecessary custom code;
- state **Agree** with the current recommendation or **Prefer a different option**
  (naming an option or proposing a cleaner idiomatic alternative), with concise reasons;
- flag subtle pitfalls, edge cases or missing angles.

Completion: Opus's complete item-by-item verdict returned.

## 3. Fact-check and synthesise

Verify any new factual claim Opus makes against the repository source, primary
documentation for the version in use or local observation, and keep options native to
the framework per `.agents/skills/grilling/SKILL.md`. For each item, decide whether to
keep the current recommendation, tighten it with Opus's refinements, or adopt Opus's
alternative.

Completion: every new factual claim verified and an updated recommendation settled for
each item.

## 4. Re-ask the user

Re-ask the round in the format `.agents/skills/grilling/SKILL.md` sets (`(Recommended)`
first, trade-offs, impact examples, worded so "yes" accepts all recommendations),
adding:

- the Opus consultation thread link verbatim when the runtime provides one;
- on each item, whether Opus **agreed** (noting adopted refinements) or **preferred a
  different option** (and why).

Completion: every item re-asked with its Opus verdict, and the turn ended to wait for
the user's answers.
