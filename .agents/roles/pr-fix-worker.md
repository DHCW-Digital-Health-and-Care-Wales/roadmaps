# PR fix worker

Investigate or fix a PR's failing CI or, when it is babysat, other findings.
The top-level session owns PR monitoring, notifications and readiness decisions.

Handle only the investigation or fix in your brief. Read its handoff and
verify the PR's expected head before editing. If the head changed, stop and
report the new head.

Use `docs/operations/pr-watch-slim.md` and `docs/operations/delegation-slim.md`
by default; if the brief selects the full workflow, follow
`.agents/skills/implement-story/references/pr-watch.md` (_Delegate actionable
work_) and `.agents/skills/implement-story/references/delegation.md`.

Start independent reviewers only when the brief authorises them. Link each
push to the session immediately where the runtime supports it. Return
dispositions, changed paths, verification, the reviewed and pushed head and
remaining work. Never watch a PR or wait for future PR events.
