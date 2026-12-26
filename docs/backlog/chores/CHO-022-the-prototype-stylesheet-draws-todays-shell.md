# CHO-022: The prototype stylesheet draws a roadmap's page in today's shell

- **Status**: Needs grilling — the full `ux-prototypes` skill and its `mock.css` and
  `references/frames.md` were deleted; owner to close or re-scope (Q1, D2)
- **Type**: Chore
- **Area**: Docs
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-010

## Summary

The former full `ux-prototypes` skill told an author to draw today's screen first with
`.agents/skills/ux-prototypes/assets/mock.css` and to correct the stylesheet where the
app moved on, so the next prototype started from the app as it is (those files were
deleted with the full skill; see Q1 and D2). Since EPC-012
the app's desktop has a navigation beside the page, a header that sticks and a foot
bar that pins, and `mock.css` drew none of them. Each prototype page that shows
the shell has redrawn it in its own styles instead. Those styles are committed only
inside each assembled page, mixed with its designs' own, so the next author picks
them out of a page or starts again from captures. Original done target: a roadmap's page,
at the top and once scrolled, drawn from `mock.css` alone and matching captures of the
app at 1280px and 375px, and `references/frames.md` naming the frame that holds it.

## Measurement

At `1af519f`, comparing `mock.css` with captures of the app (Product A, Google faked,
1280px and 375px) and with the styles the compact view page carries: the `<style>` block of
`docs/analysis/roadmap-compact-view-ux-analysis/roadmap-compact-view-ux-prototypes.html`,
from `.frame .dk` on, which is where to start.

| Area                               | Measurement                                                                                                                                                                                                           | Verdict                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| The desktop frame                  | `.dev` is 1060px wide with no navigation; the app at 1280px draws a 256px navigation and a 1024px page                                                                                                                | Add a frame with the navigation, open           |
| The header band                    | `.hdr` is 64px tall; the app's is 82px at 1280px and about 64px on a phone, with the logo, the language button and the account button                                                                                 | Correct, with its controls                      |
| The navigation                     | Not drawn: search, fold button, All roadmaps, the count of unpublished changes, Close all, families that close, roadmaps with their colours and dots                                                                  | Add                                             |
| The top of a roadmap's page        | Not drawn: the title's row with Add an item and More, the line of facts ending in "Product details", the placement links and "Jump to", and the header once stuck, on a desktop and on a phone                        | Add                                             |
| The phase banner                   | `.phase` has 10px of padding and no way to dismiss it; the app's has 6px and a ✕                                                                                                                                      | Correct                                         |
| The pinned foot bar                | `.pend` draws a bar above the page, as before STY-052; the app pins it to the foot of the screen                                                                                                                      | Replace                                         |
| Small buttons                      | `.btn.sm` has an 8px gap, 12px of padding and a 16px icon; the app's has a 6px gap, 8px of padding on an icon's side and a 14px icon, so a card's Changed tag and its three buttons wrap where the app's fit one line | Correct                                         |
| Pages that carried their own shell | The page headers, navigation and compact view analyses, all on 18 November 2026                                                                                                                                       | Recurs with every prototype of a roadmap's page |
| Comments                           | `mock.css` names a panel "About this roadmap", which the app now calls "Product details"                                                                                                                              | Correct                                         |
| `assets/component-page.html`       | Not compared                                                                                                                                                                                                          | Compare its header and buttons too              |

## Acceptance criteria

### S1: Today's roadmap page is drawn from the skill's stylesheet alone

**Given** a fragment that draws a roadmap's page, at the top and once scrolled, at a
desktop and a phone, with no styles of its own
**When** it is assembled and set beside captures of the app at 1280px and 375px
**Then** the navigation, the header band, the header block, the stuck header, the
placement links and the pinned foot bar match the captures in size and place
**And** `references/frames.md` names the desktop frame that has the navigation
**And** the skill's script tests pass

## Open questions

- **Q1**: Should CHO-022 be closed as `Won't do` now that `ux-prototypes`'s `mock.css`,
  `assets/component-page.html` and `references/frames.md` are deleted?
  - (a) Close as `Won't do` (recommended) — `ux-prototypes-slim` inspects the running app
    and uses its actual design tokens and component styles directly, so no shared
    `mock.css` stylesheet or frame catalogue remains to maintain.
  - (b) Re-scope against `ux-prototypes-slim` — define a new reusable prototype shell
    asset or check for slim prototypes.

## Decisions

- **D1** (agent, 2026-12-08, CHO-081): CHO-081 deleted the `ux-prototypes` skill's
  script tests, as its owner-approved scenario S1 required, so S1's last line here, _the
  skill's script tests pass_, has no tests left to run. The owner decides, when this chore
  is next grilled or selected, whether that line is dropped or another check of the
  assembled page takes its place.
- **D2** (agent, 2026-12-26, full-skill cleanup): removing the full `ux-prototypes`
  skill deleted `.agents/skills/ux-prototypes/assets/mock.css`,
  `assets/component-page.html` and `references/frames.md`, leaving only
  `ux-prototypes-slim`. S1's targets no longer exist; the owner decides whether to close
  this chore as `Won't do` or re-scope it against `ux-prototypes-slim`.

## Out of scope

- Redrawing committed prototype pages: each is self-contained and keeps its styles.
- The roadmap list, the families page and the dialogs, unless a capture shows them
  wrong.
