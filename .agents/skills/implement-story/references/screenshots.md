# Capture and attach delivery screenshots

Any record that changes visible UI publishes screenshots of every screen and
state it built or changed. Keep a manifest in the task handoff with each
capture's local path, caption and published URL. Captions say which scenario,
viewport, screen and state the image shows; mark diagnostic or superseded
captures so they are not mistaken for the final UI. Deduplicate identical
images, not distinct states. Use fake data only; never capture a real Google
account, token or spreadsheet.

## Capture

Run each capture with `scripts/agent/screenshot-capture.sh <target> <before|after>
<spec> --record <record-id>`: its `--help` gives the targets, how it builds and serves
them or takes `--url`, the settings Playwright runs with, and the fixture `test` each
target's spec imports. Keep the spec in a scratch directory, not in the repository,
unless it is a proper E2E test. One spec serves both phases: it reads `PHASE` and
`SHOTS` from `process.env` and saves each capture to `` `${SHOTS}/<name>-${PHASE}.png` ``.
When a run fails, read the log it names: an interrupted run reports the test and the
locator it was waiting on. For a dark capture, call `useTheme(page, "dark")` from
`./e2e/fixtures/look` before navigating: the app is light until the user chooses dark
(ADR-005), so `colorScheme: "dark"` alone captures the light theme.

Capture each state once in the base: desktop (1280 px), light, English; a state
that exists only at phone width has 375 px as its base. Each further capture
differs from its base in one axis. For each screen (page, panel or dialog) the
change built, or whose layout or styling it changed, add the main state at phone
(375 px) and, where the app has a dark theme, in dark; add those for another
state only where its layout or colour could break differently. Capture Welsh
(`cy`) only when the record or the owner asks for Welsh screenshots; a record
asking that states work in Welsh asks for tests, not captures.
Save every capture, in an orchestrated run too, under
`.artifacts/screenshots/<record-id>/` at the root of your checkout
(git-ignored) with descriptive names, e.g.
`s1-roadmaps-desktop-dark-en-after.png`.

## Before and after

At the start of the delivery session, read enough of the requirements to
identify the screens and states that will change. Before editing their
implementation, capture before screenshots of the existing UI with the same
fakes, viewports and themes, and record the starting revision in the manifest.
For newly discovered UI scope, capture its baseline before changing it. A new
screen or state with no predecessor has no baseline and is published as new; a
changed entry point to it gets its own before/after pair. If capture is
impossible, record the missing baseline and blocker; never reconstruct it from
an already edited UI or label an after capture as before. Do not reset the
checkout merely to obtain a baseline: serve the base revision with
`./scripts/agent/screenshot-baseline.sh <base> <editor|public-site>` (`--help`
for its options), which builds it from a scratch copy with its own dependencies
and the checkout's `apps/editor/.env*.local`, prints its URL once it accepts
connections, serves until stopped and then removes the copy. Run it in the
background, run the `before` phase against its URL with `--url`, and stop it by its
PID once the captures are taken.

After the review fixes, capture the matching after states with comparable
viewport, data and navigation. Publish every pair and every new capture in the
PR. A change no user sees needs no screenshots.

## Read a risk-based sample

Once the after captures are taken, publish the full set, but read only the
after captures a risk points at, and fix what looks wrong before publishing:

- A copy-only change whose tests pass: read none.
- A layout or behaviour change: read a mix of light and dark, desktop and
  phone, on the screens most likely to break; read more once one shows a
  problem.
- Of any Welsh captures, read only those whose longer copy may overflow.
- Read a before capture only to diagnose a problem in an after capture or in
  the capture itself.

For layout-heavy UI, also start a fresh read-only subagent on the economy or
standard tier (`.agents/lanes.md`) with the after captures' paths and this
checklist: clipped or overflowing text, overlap, dark-mode contrast, visible
focus, breakage at 375 px. It returns only the suspect filenames, each with a
one-line reason; open those yourself. Skip it for a copy-only or small change.
Record in the manifest which captures you read and why, and the checker's
suspects.

## Attach to the PR

Never commit screenshots or host them anywhere but GitHub. A local path or a
chat attachment is not a GitHub attachment.

Write the PR body with local Markdown image references in its Screenshots
section, captioned and laid out as that section's template comment sets, and
pass each referenced file with its own `--attach` flag:

```sh
gh pr create --base <base branch> --head <branch> --title '<title>' --body-file <body-file> \
  --attach <dir>/s1-roadmaps-desktop-light-en-before.png \
  --attach <dir>/s1-roadmaps-desktop-light-en-after.png
```

`gh pr edit <n> --body-file <body-file> --attach <file>` does the same for an
existing PR. The CLI uploads the images and rewrites matching local references
to hosted URLs, keeping alt text and placement; an unreferenced attachment is
appended at the end, so reference every capture. Afterwards read back the PR
body to confirm every local reference became a hosted URL, since an upload can
skip one without an error; re-attach any left local with `gh pr edit --attach`
of that file, and record the URLs in the manifest.

Add captures from later fixes without replacing other PR sections: keep
published URLs, upload only new captures, and update superseded captions. If
uploading fails, keep the local captures, report the exact blocker in the PR's
Verification and the handoff, and list the local absolute paths in your final
reply; never claim a machine-local path is visible to a GitHub reviewer.

Always list every final screenshot's absolute local path in your final reply,
so the owner can view them without opening the PR.
