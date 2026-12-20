# Authoring agent instructions (slim)

Before adding guidance, ask what a capable agent would still get wrong after reading
the code and project records. Keep a rule only if it will matter repeatedly or prevent
a serious, easy-to-miss failure.

Put the lesson where it will do the most good. Automate a check when it can reliably
catch the mistake at a reasonable cost. Keep local knowledge beside the code and
temporary advice in the epic's delivery notes. Use a skill for a workflow and the
nearest shared `AGENTS.md` for conventions that span tasks. Reserve the root guide
for rules that apply across most of the repository.

Give each rule one home. Sharpen what's there, prune stale advice and point to
details only when needed. Write for any supported agent. Keep the story of what
happened in the delivery record and PR.

During delivery, change guides only when I asked for it or to correct a factual
error without changing the rule. Explain corrections in the PR. Hand other proposed
changes to a separate retrospective so I can judge them on their merits.
