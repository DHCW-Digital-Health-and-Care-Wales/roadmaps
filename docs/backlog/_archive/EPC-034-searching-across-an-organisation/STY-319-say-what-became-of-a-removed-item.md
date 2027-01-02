# STY-319: A link to a removed item says what became of it

- **Status**: Done
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-034-searching-across-an-organisation](../../EPC-034-searching-across-an-organisation/README.md)
- **Depends on**: STY-315 (hard), STY-316 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015 §History, ADR-019
- **Delivered**: _(PR link in merge history)_

## Summary

Someone may follow a link from an old email or minutes to an item a colleague has since
removed. The roadmap then opens with a notice naming the item, who removed it and when, with a
way to its history. Without this, the page could only say the item isn't there, and the reader
couldn't tell a dropped plan from a broken link. An item moved to **Not doing** or delivered
isn't removed: its link still finds it.

## Acceptance criteria

### S1: The notice says who removed it and when

**Given** an item a colleague removed and saved
**When** a member, Viewers included, opens its address
**Then** the roadmap opens at the top with a notice such as "Carys Evans removed 'Appointment
letters by text' on 12 May 2026"
**And** the name is the item's when it was removed, whatever the link's age
**And** where the person's name can't be shown, it says so as the history panel does
**And** focus goes to the notice, which can be dismissed.

### S2: It leads to the item's history

**Given** that notice
**When** the reader chooses its **History**
**Then** the item history panel opens on that item, whose newest save is the removal and says
where the item was
**And** closing the panel returns focus to the notice.

### S3: An item with no history

**Given** an address naming an item that was never saved on this roadmap
**When** a member opens it
**Then** they see "This item isn't on this roadmap", as in `STY-315` S6.

### S4: The history can't be read

**Given** a removed item whose history is loading, or fails to load
**When** the page opens
**Then** the roadmap can be read meanwhile
**And** a failure leaves the notice of S3, never naming a person or claiming a removal.

### S5: What is on the roadmap comes first

**Given** an item that is on the shared draft again, or that only the reader has removed,
privately
**When** they open its address
**Then** the page goes to the item, as in `STY-315`, with no notice of a removal.

### S6: It works in Welsh, by keyboard and on a phone

**Given** the interface in Welsh, a 320 px screen, or no mouse
**When** the notice shows
**Then** all of it has Welsh copy, the item's name is in the reader's language where it has it,
and nothing scrolls sideways.

## Decisions

- **D1** (owner, 2026-12-31, EPC-034 grilling round 2 Q4 #a): a link to a removed item opens the
  roadmap with a notice of who removed it and when, and its history, over "Page not found".
- **D2** (agent, 2026-12-31): the notice comes after `STY-316`, which puts the history panel on
  this page, over adding the panel twice.

## Starting point

- The history read gives a removed item's title, but the editor drops it: `to-item-save.ts` keeps
  only where the item was. Both the notice and the panel's heading need it.
- The item history read outlives the removal, and answers `404` for an item never saved on the
  roadmap. An ID can come back, when a stale tab saves its "new" item again (ADR-015), so check
  the items before the history.

## Out of scope

- Putting a removed item back: `STY-190`.
- An item typed in again after its removal is a new item, and the old link stays with the old one.

## Delivery

In API mode the address of an item a colleague has removed opens the roadmap with a notice of who
removed it and when, and its **History**. Google Sheets mode has no such address and draws what it
drew before.

### Departures

None. Choices the scenarios leave open:

- **Where the person's name can't be shown, the sentence turns round**: "… was removed on 12 May 2026.
  Removed by: Name unavailable", with the history panel's own words for it.
- **Closing the panel gives focus to the notice's History button**, or to the roadmap's title if the
  notice has gone meanwhile.
- **Back from a saved version, the notice shows again with focus**, by whatever way the reader reached
  the version, as it still says why the item isn't there. **Back to shared draft** opens the roadmap's
  own address, as it does from anywhere.
- **Nothing shows while the history is first read**, or if the session ends before it is, so that one
  notice doesn't turn into another. A notice already showing stays through an expired session
  (ADR-018).
- **A history whose newest save isn't a removal gives the plain notice** (S3), as the item may be on
  its way back. So does a **Refresh** that can't read the history again, until one can.
- **A notice that comes late leaves focus alone** if the reader has gone to a control or scrolled on.
- **The day is given without the time**, which the history has.

### Contract for dependents

See the epic's
[delivery notes](../../EPC-034-searching-across-an-organisation/delivery-notes.md).

### Scenario evidence

<!-- prettier-ignore -->
| Scenario | Held by |
| --- | --- |
| S1 | `roadmap-detail-page-removed-item.test.tsx` (what it says, to a Viewer and where no name can be shown, focus and dismissal) |
| S2 | `roadmap-detail-page-removed-item.test.tsx` (the panel, focus back, and the way back from a version) |
| S3 | `roadmap-detail-page-linked-item.test.tsx` (an item never saved here), `roadmap-detail-page-removed-item.test.tsx` (a newest save that isn't a removal) |
| S4 | `roadmap-detail-page-removed-item.test.tsx` (a slow, failed or interrupted read, and a failed **Refresh**) |
| S5 | `roadmap-detail-page-removed-item.test.tsx` (an item removed privately, or back meanwhile) |
| S6 | `roadmap-detail-page-removed-item.test.tsx` (Welsh, and a title with none), `api/linked-item.spec.ts` (320 px in Welsh, with focus) |

### Observations

<!-- prettier-ignore -->
- [experiment:timely-startup-checks] 2027-01-02 STY-319/four-launches counter | delivery agent, Claude Opus 5.6, high | 035c7d8d5 | read each new worker's status three minutes after its launch | round 1's five, round 2's three and the final pass's one were each read at about three minutes or had reported by then, with local work in between, and the recheck's had reported | none, every worker had started | STY-319 Delivery
- [experiment:gate-timing-after-reviews] 2027-01-02 STY-319/gate-held counter | delivery agent, Claude Opus 5.6, high | 035c7d8d5 | run the gate once the reviews have settled the code | the brief asked for it then; focused suites and the edited browser specs ran after each round of fixes, and the gate waited for the final recheck | no gate was cancelled | STY-319 Delivery
- [experiment:interaction-cases-before-review] 2027-01-02 STY-319/second-way-back-missed support | delivery agent, Claude Opus 5.6, high | 035c7d8d5 | work through what can change under the page before review | ten cases were worked through and tested first, but not a read that fails after one that worked, a second way to a version, or a reader who has only scrolled: round 1 found all three, and the fixes to the way back and to failed reads each needed one more in round 2, and the way back another in the final pass | three rounds of fixes to one return path | STY-319 Delivery
