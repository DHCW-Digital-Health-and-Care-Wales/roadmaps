---
name: consult-opus
description: Get an independent Claude Opus view on open decisions. Use when the user asks to "consult Opus", or for an Opus view on questions, options or a plan.
---

# 1. Consult Opus

Gather the numbered questions and options (marking each current recommendation), any
already-settled prerequisite decisions then start one fresh read-only Claude Opus 5.5 
subagent to review each decision, and recommendation against idiomatic standard approaches,
clean and secure code, and avoiding awkward workarounds or unnecessary custom code. 
Ask Claude whether it **Agrees** with the current recommendation or **Prefers a different
option** (naming an option or proposing a cleaner idiomatic alternative), with concise reasons.

## 2. Re-ask the user

Re-ask the round, adding on each item, whether Opus **agreed** (noting adopted refinements)
or **preferred a different option** (and why).
