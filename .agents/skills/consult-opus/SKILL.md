---
name: consult-opus
description: Get an independent Claude Opus view on open questions, options or a plan. Full version; use only when requested.
disable-model-invocation: true
---

# Consult Opus

## 1. Ask Opus

Gather the numbered questions and options (marking each current recommendation), any
settled prerequisite decisions and the paths Opus should read. Start one fresh read-only
subagent on the latest Claude Opus; if none is available, say so and stop. Ask Opus, per
item, whether it **agrees** or **prefers a different option** (or a cleaner idiomatic
alternative), judged on idiomatic standard approaches, clean and secure code, and no
awkward workarounds or unnecessary custom code, with concise reasons. Verify any new
factual claim it makes before relying on it.

## 2. Settle or re-ask

Settle any item the calling skill leaves to you and list it as decided, with the reason.
Re-ask the user the rest, adding on each item whether Opus **agreed** (noting refinements
you adopted) or **preferred a different option** (and why).
