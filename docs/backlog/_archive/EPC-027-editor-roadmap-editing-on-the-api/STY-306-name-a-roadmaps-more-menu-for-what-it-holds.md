# STY-306: Name a roadmap's More menu for what it holds

- **Status**: Done
- **Type**: Feature + Copy
- **Area**: Features/UI + i18n (en + cy) + E2E
- **Epic**: EPC-027-editor-roadmap-editing-on-the-api
- **Depends on**: STY-308 (preferred order)
- **Binding ADRs**: ADR-008, ADR-010
- **Delivered**: _(PR link in merge history)_

## Summary

A roadmap's page keeps its less-used actions under **More**, shown as "…" alone on a small
screen. Neither says what is inside. The menu becomes **Manage** (_Rheoli_) for people who can
change something about the roadmap, and always shows that word. A Viewer has nothing to manage,
so they get **Refresh** as a button and, where the menu offers it now, the Cards and Compact
switch. What each person can do stays the same.

## Acceptance criteria

### S1: The menu says what it is for

**Given** a member who may edit, publish or manage the leads of a roadmap
**When** they open its page at any width, pinned or not, down to 320 px, in English or Welsh
**Then** the menu shows the word **Manage** (_Rheoli_), never "…" or an icon alone
**And** it holds what **More** holds now, in the same places and order
**And** the title, **Add an item**, **History** and **Jump to** still fit without scrolling
sideways.

### S2: A Viewer has no menu

**Given** a member who may do none of those, on a wide enough screen that the header now puts
**Refresh** and the choice of Cards or Compact in the menu once it pins
**When** the header pins
**Then** **Refresh** stays a button, with the Cards and Compact switch beside it, the view in use
marked
**And** choosing a view does what it does now, and focus stays on the control used
**And** elsewhere they have the **Refresh** button they have now.

### S3: Access can change while the page is open

**Given** a member whose access changes while the page is open
**When** the menu gives way to the buttons, or takes their place
**Then** keyboard focus on one goes to the other, never to the top of the page.

### S4: Help text names the same menu

**Given** the Account page's hint, which sends leads to a roadmap's **More** menu
**When** a lead reads it
**Then** it says **Manage** (_Rheoli_) in both languages.

## Decisions

- **D1** (owner, 2026-12-30,
  [question 7](../../../analysis/review-changes-header-ux-analysis.md#outcome)): rename this menu in
  a story of its own, apart from the review's **View** menu (STY-307).
- **D2** (owner, 2026-12-30, chat): **Manage** (_Rheoli_) for people who can change the roadmap,
  and **Refresh** with the Cards and Compact switch for Viewers, over **Roadmap options** for
  everyone or **More** with the word always showing. Changes the "…" of STY-060 S2 and STY-065 S7 and, for
  Viewers, STY-067's choice of view in **More**.
- **D3** (agent, 2026-12-30): the word always shows, over a gear on a small screen, since the owner
  finds "…" ambiguous and a gear is easily read as settings for the whole app.
- **D4** (agent, 2026-12-30): a member who may only publish, or only manage leads, counts as someone
  who can change the roadmap, since their menu holds more than **Refresh** and the view.
- **D5** (agent, 2026-12-30, following STY-191 D2): S2 keeps **Refresh**
  only until automatic checks cover this roadmap in API mode. STY-191 removes
  the button. Keep the view switch and do not restore a retired action.

## Starting point

Audited at `b2965dd5e`.

- **Focus is handed over today only for a read-only member** (`useFocusHandOff` in
  `roadmap-header.tsx`). S3 also covers someone who gains or loses edit, publish or leads rights,
  with the menu open or closed.
- **Google Sheets mode shows the same menu, and tests in every mode find it by its name**: the Sheets,
  API and full-stack E2E specs, their shared fixtures and the accessibility snapshots, in English and
  Welsh.

## Delivery

### Departures

None. Choices the scenarios leave open:

- **On a phone the header's rows wrap rather than squeeze.** Each part has a least width, and one with
  no room beside its neighbour takes a line of its own. At 320 px History and **Manage** go under the
  title, and **Jump to** and **Compact view** under **Add an item**. This also ends a fault on `main`: at
  320 px in Welsh that row ran 9 px past the page's margin and **Jump to** showed no words.
- **Pinned on a phone, Add an item's icon sits beside History**, at the end of the title's row, over a third
  pinned row. That leaves the second row to **Manage**, **Jump to** and **Compact view**, in the order the
  keyboard reaches them, so "Jump to: Later" and "Neidio i: Hwyrach" are whole at 360 px and wider. At 320 px
  they are cut after "Jump to:" or "Neidio i:", as STY-060 S5 allows, their accessible name and list whole.
  The title has 48 px less, on its two lines.
- **While the page is read again the spinner takes the chevron's place in Manage**, over a spinner in
  front of the word, so the button never grows.
- **A Viewer's pinned controls go under the title where the title would have under 112 px**, as at 1024 px
  with the navigation dragged to its widest. At the navigation's starting width they share the row.
- **Focus on a view goes to the page's own switch as the header lets go**, to the same view. Choosing
  **Compact** can shorten the page enough for that on a tall screen, such as a tablet.
- **Focus on Add an item goes to Manage or Refresh** when the member may no longer edit, beyond what S3
  names.
- **A status of one long word wraps on a phone.** On `main` it scrolled the page sideways too.

### After the PR opened

CI's API E2E run failed `accessibility.spec.ts`'s "sticky History leaves room for the current section at
375px" in both languages: **Manage**, beside **Add an item**, cut "Jump to: Now" (STY-294 S2). No Playwright
suite had run locally, and this record had taken the cut as allowed. Moving **Add an item** fixed it, with that
test unchanged.

### Observations

- [experiment:timely-startup-checks] 2026-12-30 STY-306/round-one-launches counter | delivery agent, Claude Opus 5.6, high | bf6b5c55d | read each new worker's status three minutes after its launch | one of round 1's four reviewers had reported by then, and the other three were read together at about three minutes, with fixes made in between | none, every worker was running or finished | STY-306 Delivery

### Contract for dependents

Under `apps/editor/src/features/roadmaps/`:

- **`RoadmapManageMenu` (`components/roadmap-manage-menu.tsx`) was `RoadmapMoreMenu`**, its words are
  `roadmaps.manage`, and tests open it with `openManage` and `chooseFromManage`.
- **`useFocusHandOff` (`hooks/use-focus-hand-off.ts`) keeps focus as header controls go.** Wrap a control
  that can go in a `holderRef`. `takerRef` holds what focus falls back to, now Manage or Refresh, and must
  stay on the page. STY-191 retires **Refresh**, so there a Viewer's header needs another taker.
- **`RoadmapHeader` takes `pageViewSwitch`**, what holds the page's own Cards and Compact switch.

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `api/read-only-roadmap.spec.ts` (_Rheoli_ at 320 px, at the top and pinned, with every control on screen), `api/accessibility.spec.ts` (**Jump to** whole at 375 px, pinned, in both languages), `roadmap-header.spec.ts` (**Manage** at 375 px and wider), `roadmap-controls.spec.ts` (a long unbroken word as the status and in Product details, at 375 px), `roadmap-detail-page-read-only.test.tsx` and `roadmap-detail-page-assigned-leads.test.tsx` (who has it, and what it holds); observed run: 20 widths from 320 to 1600 px in each language, at the top and pinned, and eight more beside the widest navigation |
| S2 | `api/read-only-roadmap.spec.ts` (Refresh and the switch, whole, in Welsh and beside the widest navigation; focus on the view chosen, and on the page's switch as the header lets go) |
| S3 | `roadmap-header.test.tsx` (each right gained and lost, the menu open and closed), `api/read-only-roadmap.spec.ts` (pinned, from the open menu); observed run: 24 changes of access, at the top and pinned, by pointer and keyboard, and while the menu closes |
| S4 | `account-page-assigned-roadmaps.test.tsx` (both languages), `api/account.spec.ts` |
