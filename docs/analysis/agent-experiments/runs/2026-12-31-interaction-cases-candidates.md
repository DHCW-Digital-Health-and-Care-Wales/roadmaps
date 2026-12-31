# Candidate wording for the interaction cases plan

**This is a proposal under test. It is not in force.** The live guides are unchanged.
The [plan](2026-12-31-interaction-cases-plan.md) says how to test it, and only the owner can adopt it.

## The one change

Baseline: `a4d2286259531ddd8b1e326840fe96b271b448f8`. Branch `try/interaction-cases`, local only, never pushed or merged.

`apps/editor/AGENTS.md` (first 12 digits of its SHA-256 at the baseline: `d8cf6e28cb8a`), under _Conventions_:

```diff
+- Where a change pins, moves or re-lays out what someone is reading or has focus on, work
+  its transitions through. Before coding, name what can move the page (a new width or
+  height, a bar that grows, a panel closing, a control changing place, their own scroll)
+  and what they should still see, starting from what existing specs assert of the same
+  controls. Before review, do each one in Chromium, at rest and part-way through a scroll,
+  and check focus, any count or label and the text in view together. A list of cases not
+  yet run is not evidence.
 - Leave primitive styling checks to `apps/editor/build/design-token-lint.ts`,
```

It is one practice, from naming the transitions to doing them. Two things follow from testing it whole:

- A gain can't be credited to the naming or the doing alone. The plan scores both, so a trial that only names them shows up.
- The clause about existing specs matters most in task 4. Report that task on its own.

## Why a guide and not the brief

The record proposed adding it to the brief. A guide is where it would live if adopted, so the trial tests the
exact text and whether agents act on it there. The brief then stays the same in both arms.

Both briefs also carry a one-line list of layout risks, as the 30 December briefs did. **Both arms receive a list.
Only the candidate is told to work through the transitions.**

## Checks on a scratch copy

- The edited guide passed `build/agent-guides.test.ts` and Prettier. The change adds 7 lines and takes the file to
  9,699 characters.
- That test sets no character limit for `apps/editor/AGENTS.md`. Its limits cover the root guide and the slim
  guides. `implement-story-slim` has 7 of its 1,300 characters left, so the wording can't go there.
- Leave `scripts/agent/eval/rules.txt` alone on the scratch branch. Refresh it if the wording is adopted.

Before a run, `git diff --stat a4d22862 try/interaction-cases` must list `apps/editor/AGENTS.md` alone. A
changed wording is a new candidate and starts again at the first check. Its author sees development results only.

Open PR #938 edits the same guide. If it merges before the run, pin the new baseline and
rebase this diff.
