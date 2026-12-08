# CHO-096: Skill scripts drop the interfaces only their deleted tests used

- **Status**: Proposed — declined from CHO-081's review as outside a tests-only chore
- **Type**: Refactor
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: none
- **Suggested model**: Haiku — remove one unused option and the `export` keywords no
  caller imports, in two skill scripts
- **Delivered**: _(PR link in merge history)_

## Summary

CHO-081 deleted the skill scripts' test suites, which were the only callers of part of
their code. `ux-prototypes`' `checkPage` still takes a shared `browser` and its header
still offers it "for in-process reuse", and `session-timeline.mjs` still exports ten
functions nothing imports. knip reports neither, since both files are entry points. A
later editor keeps that code alive, believing something uses it. Done looks like: each
script exposes only what its command line uses.

## Measurement

At commit `a8ef959c`:

| Area                                                  | Measurement                                                                                                                                 | Verdict                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `.agents/skills/ux-prototypes/scripts/check-page.mjs` | `checkPage(source, out, { browser })` (line 65), its `!sharedBrowser` close (line 213) and the header line 8; no importer in the repository | Drop the option, its branch and the header line                       |
| `.agents/skills/retro/scripts/session-timeline.mjs`   | 10 exported functions (lines 142–602); no importer in the repository                                                                        | Drop each `export` keyword; keep the functions the command line calls |

## Acceptance criteria

### S1: The skill scripts expose only what their command lines use

**Given** `check-page.mjs` and `session-timeline.mjs`
**When** the chore is delivered
**Then** `checkPage` takes no shared browser and its header offers no in-process reuse
**And** neither script exports a function no file imports
**And** each script, run as its `SKILL.md` runs it, behaves as before (an observed run
recorded in Delivery).

## Decisions

## Out of scope

- Adding tests for the skill scripts (root `AGENTS.md`: test local or skill scripts only
  when a silent bug crosses a security or deploy boundary).
