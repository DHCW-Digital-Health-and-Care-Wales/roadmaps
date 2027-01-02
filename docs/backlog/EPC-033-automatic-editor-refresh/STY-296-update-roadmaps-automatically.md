# STY-296: Keep Roadmaps, navigation and Search results current

- **Status**: Proposed — timing, catch-up grace, Update automatically setting, Check now and silent count rules settled in grilling rounds 1–3.
- **Type**: Feature + Refactor
- **Area**: Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: STY-295 (hard)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018, ADR-019, ADR-020
- **Delivered**: _(PR link in merge history)_

## Summary

In API mode, staff see current roadmaps, assigned leads, change indicators and Search results within about a minute while visible, and on arrival, return or reconnect—without **Refresh** or **Retry**. Updates apply quietly in place, keeping filters, scroll, keyboard focus and an open **Add a roadmap** form intact. Brief failures stay quiet; prolonged uncertainty warns after five minutes (with a 10-second catch-up grace after absence). An editor-wide **Update automatically** checkbox in the Account menu stops periodic checks, showing a quiet paused line with **Check now** and **Turn on**. Sheets and the public site stay unchanged.

## Scope

Establish the shared API-mode detached automatic-check mechanism and the editor-wide **Update automatically** preference in `features/` and `components/ui/`, and opt in the **Roadmaps** page (`/$tenantSlug/`), its sidebar navigation while on opted-in routes, and **Search results** (`/$tenantSlug/search`, since `STY-320` is already delivered). Retire **Refresh** and data-only **Retry** controls on Roadmaps in API mode and replace Search’s manual-refresh copy in English and Welsh (`i18n/`). Keep other routes isolated until their own EPC-033 stories opt them in, and leave Google Sheets mode and `apps/api/` unchanged.

## Acceptance criteria

### S1: Roadmaps, navigation and Search results stay current within about a minute (EPC-033 R1 Q1, Q3; D1, D9, D10)

**Given** a connected API-mode member with **Update automatically** on, viewing Roadmaps (`/$tenantSlug/`) or Search results (`/$tenantSlug/search`) in a visible tab
**When** a colleague adds, edits, saves, publishes, unpublishes or removes a roadmap, or changes assigned leads
**Then** the editor checks `roadmaps` and `assignments` automatically about every minute (with jitter) and applies changes quietly in place—updating cards, counts, assigned leads, change cues and the navigation sidebar together with no routine success banner, highlight or lead-skeleton flicker
**And** on Search results, only roadmaps whose `savedRevision` increased or that were newly added have their items reread through each roadmap’s own read (never polling all organisation items), and removed roadmaps are dropped
**And** hidden or offline tabs run no periodic timer.

### S2: Arrival, return and reconnect catch up with a 10-second grace window (D1, D2, D3, D12)

**Given** a member with **Update automatically** on returns to a hidden or sleeping tab (including a laptop briefly reporting offline while Wi-Fi reconnects), reconnects after losing connectivity, or navigates to Roadmaps or Search results when the cached scheduled data is more than five minutes old
**When** the page becomes visible, reconnects or opens
**Then** the editor coordinates with STY-295’s passive session check (without racing it through duplicate reconnect refetches) and runs a catch-up check of `roadmaps` and `assignments`
**And** it stays quiet during one catch-up grace window of about 10 seconds before showing the five-minute warning, running that full window even if an early attempt fails, never restarting it on rapid tab switches and never hiding a five-minute warning that is already on screen until a check succeeds
**And** if the catch-up check succeeds within the grace window, no warning flashes.

### S3: Prolonged failure warns once after five minutes and clears on recovery (EPC-033 R1 Q4; D2, D11)

**Given** usable Roadmaps or Search results data is already on screen and **Update automatically** is on
**When** automatic checks of `roadmaps`, `assignments`, or a changed roadmap’s follow-up Search items fail repeatedly (including transient network errors, 5xx or 429 throttling)
**Then** the editor spaces retries with bounded backoff, jitter and `Retry-After` handling, stays quiet for five minutes from the oldest confirmed check of the shown scheduled data, and then shows one polite `warning` alert (with no **Retry** button) naming the last-checked time (adding the date when not today, and noting offline when the browser is offline)
**And** both `roadmaps` and `assignments` failing combine into a single alert showing the older timestamp; Search reads that are not yet polled here (people and filter lists) never trigger the five-minute age warning
**And** the warning clears automatically on the next confirmed check and never stacks over an expired-session notice.

### S4: Missing data, access refusals and permanent errors surface immediately without data-only Retry (D2, D10, D11)

**Given** an API-mode member on Roadmaps or Search results
**When** an initial load fails with no usable data yet (initial `roadmaps`, initial `assignments` once roadmaps loaded, a never-loaded Search read, or a newly added roadmap’s first item read on Search), or any check receives an access refusal (`forbidden` / `not-found`) or permanent contract error (`invalid-data` / `invalid-response`)
**Then** Roadmaps has no **Refresh** button and no data-only **Retry** buttons, and Search replaces `"Search again to load:"` in English and Welsh
**And** transient missing-data failures show the problem immediately in place (never claiming “Nothing matches” on Search while a new roadmap’s items are unread) and retry automatically with backoff and on reconnect/return
**And** `forbidden` and `not-found` trigger an immediate session check rather than waiting five minutes, and `invalid-data` / `invalid-response` stop tight retries without promising automatic recovery.

### S5: Editor-wide Update automatically setting in the Account menu (grilling R1 Q2a; D4, D13)

**Given** an API-mode member holding a session (connected or expired)
**When** they open the Account menu in the header
**Then** a ticked **Update automatically** checkbox item sits beside Theme (omitted when signed out, omitted on the Account page and absent in Google Sheets mode), on by default, remembered on this device, synced across open tabs in the same browser and falling back to in-memory for the visit if browser storage is blocked
**And** turning it off immediately stops periodic timers and cancels any timer-started check in flight
**And** turning it back on immediately triggers a catch-up check on visible opted-in tabs regardless of data age (using S2’s 10-second grace if data is over five minutes old) and restarts the ~1-minute timer.

### S6: Quiet paused status line, Check now, Turn on and no periodic checks while off (grilling R2 Q1a, Q2b, R3 Q1a; D6, D7, D8, D14)

**Given** **Update automatically** is turned off in API mode on Roadmaps or Search results
**When** the member views the page, clicks **Check now**, clicks **Turn on**, or loses access remotely while the tab stays open
**Then** no periodic data, session or access checks run (while arrival, return, reconnect, explicit search, **Check now**, actions needing the server, STY-295 deadline checks, activity reports, private-sync retries and per-read initial-load recovery continue)
**And** while the session is live, a quiet plain-text status line appears immediately on the page (“Automatic updates are off. Last checked at 09:40.”, using the oldest confirmed check of the shown scheduled data, or “Couldn’t check. Last checked at 09:40.” if an arrival, return or **Check now** read fails) with a small secondary **Check now** button first and a visually lighter **Turn on** button (accessible name “Turn on automatic updates”) beside it—never shown while automatic updates are on, and replaced by STY-295’s notice once the session ends
**And** **Check now** always starts a fresh read (even within a minute or while an older read is in flight), stays in place and focusable while busy, and announces its outcome once politely; if an initial load failed while off (no last-checked time), the error panel offers **Check now** alongside automatic recovery
**And** **Turn on** re-enables automatic updates across open tabs, triggers an immediate check, removes the line and moves focus cleanly via `useRescueFocus`.

### S7: Disruptive list changes preserve place, focus and open forms (D1, D15)

**Given** a member browsing Roadmaps, its sidebar navigation (desktop, folded rail or phone drawer) or Search results, or filling in the **Add a roadmap** dialog
**When** a check adds, removes, renames, reorders, reassigns or moves roadmaps across families
**Then** sidebar filter text, **All / Assigned to you** view, closed families, Search query/filters and typed **Add a roadmap** fields stay intact
**And** updates defer committing while a pointer is pressed, preserve the scroll position anchored on the focused card (or first visible card), and refocus a focused card or sidebar link by roadmap ID if it moved to another family
**And** if a focused roadmap disappears from the current view, focus moves safely to **All roadmaps** (in the sidebar) or to the family heading, page heading or empty-state action (on the page)—never to an adjacent roadmap card or link.

### S8: Screen readers stay quiet on routine background and return checks (grilling R1 Q3a; D5, D16)

**Given** a member using assistive technology on Roadmaps or Search results
**When** an automatic background check, return check or **Check now** updates the sidebar’s changed-roadmaps count or refreshes Search results (including a slow check)
**Then** `ChangeCountAnnouncement` does not speak for those checks (refining STY-219 D6)—speaking only after the person’s own edits, saves or discards, with the full current total
**And** Search’s `useSaying` does not clear and re-announce the result count on background checks, and the paused status line is not a live region (only **Check now** and **Turn on** announce their own outcomes politely once).

### S9: Detached checks stay isolated to opted-in routes and coordinate with writes (D9, D10)

**Given** a member on Roadmaps or Search results who navigates to another route (an open roadmap, snapshot, comparison, Families, Members or Account), submits **Add a roadmap**, or enters a write hold
**When** a background check started on Roadmaps or Search results is in flight or settles late
**Then** the check runs under a detached tenant-scoped key and commits `roadmaps` and `assignments` into the shared cache atomically only if the route is still opted in, the person, session and tenant are unchanged, no shared read, write or write hold is under way, and the cached objects match what the check started from
**And** leaving Roadmaps or Search results cancels the detached check without cancelling an in-flight post-write read-back (such as `addRoadmap`’s) or flipping `isFetching` under an open detail page or publication review
**And** typing in the header search box on a non-opted-in route runs only its explicit search read, never enabling periodic polling or window-focus refetches of `roadmaps` there.

### S10: English, Welsh, responsive layouts and Google Sheets mode hold (D4, D6, D8)

**Given** English (`en`) and Welsh (`cy`), light and dark themes, phone (320 px) and desktop viewports, and both API and Google Sheets builds
**When** staff use Roadmaps, the Account menu, the paused line and Search results
**Then** every new label, warning, paused line, button and announcement has natural Welsh copy (reviewed with `copywriter-slim`), wraps cleanly at 320 px with zero horizontal overflow or axe violations and satisfies keyboard navigation and focus-fill/focus-ring rules
**And** Google Sheets mode keeps its existing **Refresh** button, **Retry** buttons, error states, `ChangeCountAnnouncement` behaviour and Account menu (without **Update automatically**) unchanged.

## Tests

Follow `apps/editor/AGENTS.md` seams, lowest first:

- **Scheduler / detached-check hook & preference store unit tests** (controlled fake timers): ~60 s visible-only polling with jitter, hidden/offline pause, bounded timeout, exponential backoff + cap + `Retry-After` on 429, permanent-error stop, 10 s grace window (full duration on early failure, survives rapid tab switches without restarting, never hides an already-shown 5 m warning), detached-commit fencing (route leave, person/tenant change, overlapping write, active write hold, changed cache object), cross-tab `storage` sync and blocked-storage fallback.
- **Component & page tests** (`roadmaps-page`, `roadmap-navigation`, `search-page`, `account-menu`, `change-count-announcement`):
  - No **Refresh** / **Retry** on Roadmaps in API mode; **Refresh** / **Retry** preserved in Sheets mode.
  - One failed check stays quiet; 5-minute combined warning shows older timestamp (date when earlier day, offline copy when offline) and clears on recovery; never stacks over expired session; `forbidden`/`not-found` triggers immediate session check.
  - **Update automatically** off: no timed data, session or access reads; arrival, return, reconnect and initial-load recovery still run; **Check now** works 30 s after the last check and during an older read; **Turn on** checks immediately and rescues focus; turning off cancels an in-flight timer check.
  - Slow background check on Search says nothing; `ChangeCountAnnouncement` stays silent on background/return/**Check now** and speaks the full total after a local edit; lead-disagreement card does not flash a skeleton on routine checks; newly added roadmap’s failed item read blocks “Nothing matches”.
  - Disruptive list updates: pointer-down deferral, scroll-anchor preservation, refocus by ID across family move, safe landmark focus rescue (**All roadmaps** / family or page heading / empty-state action) when a focused roadmap vanishes, and intact **Add a roadmap** form input + post-add navigation read-back without false write hold.
- **E2E (`apps/editor/tests/e2e/api/` and Sheets regression)**: API-mode Roadmaps and Search results quiet update, **Update automatically** toggle across tabs with **Check now** and **Turn on**, 320 px Welsh layout with zero overflow/axe violations, and Sheets mode regression confirming Refresh/Retry and Account menu stay unchanged.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q1, Q3): aim to show changes on
  visible screens within about a minute in normal conditions. Catch up on
  return and reconnect. No routine success notices or highlights. Check
  consequential actions against current server state when acting.
- **D2** (owner, 2026-12-30, EPC-033 R1 Q4): warn once after five minutes
  without a successful check of the affected data. Clear the warning on
  recovery. Explain a blocked action immediately.
- **D3** (owner, 2027-01-02, grilling R1 Q1a): when returning to a tab,
  waking from sleep (including brief offline wake-ups) or arriving on an
  opted-in page with cached data older than five minutes, allow a catch-up
  grace window of about 10 seconds before showing the five-minute warning.
  Changes: S2.
- **D4** (owner, 2027-01-02, grilling R1 Q2a): provide one editor-wide
  **Update automatically** setting in API mode (on by default, remembered
  on this device, in the Account menu beside Theme) to satisfy WCAG 2.2.2
  (Level A) across EPC-033. Turning it off stops only the periodic timer;
  checks on arrival, return, reconnect, explicit search and consequential
  actions continue. Replace the five-minute warning with a calm paused
  status line while off. Adds: S5, S6.
- **D5** (owner, 2027-01-02, grilling R1 Q3a): keep the sidebar’s spoken
  change count (`ChangeCountAnnouncement`) silent for changes discovered by
  background and return checks; speak count changes only after the person’s
  own edits, saves or discards. Refines STY-219 D6. Adds: S8.
- **D6** (owner, 2027-01-02, grilling R2 Q1a): while **Update automatically**
  is off, show a quiet status line immediately on opted-in pages
  (“Automatic updates are off. Last checked at 09:40.”) with a small
  **Check now** button beside it (and never while updates are on). Amends
  EPC-033 Design 1, EPC-034 _Freshness_ and STY-302’s audit to permit this
  control only while automatic updates are off. Changes: S6.
- **D7** (owner, 2027-01-02, grilling R2 Q2b): while **Update automatically**
  is off, make no periodic data, session or access checks. Check on arrival,
  return, reconnect, **Check now** and any action that needs the server;
  STY-295’s deadline checks, activity reports and private-sync retries
  continue. Accepted trade-off: an unattended visible page may keep showing
  already loaded content after remote sign-out, disablement or loss of
  access until the next of those checks (bounded online by the remaining
  idle time); the API still refuses every unauthorised request and the
  editor applies access loss as soon as it learns of it. Amends ADR-018.
  Changes: S6.
- **D8** (owner, 2027-01-02, grilling R3 Q1a): place a visually lighter
  **Turn on** button (accessible name “Turn on automatic updates”) right
  beside **Check now** on the paused status line rather than a prose tip
  pointing to the Account menu, so an accidental toggle or shared-device
  setting is reversed in one click and fits cleanly at 320 px in Welsh.
  Changes: S6.
- **D9** (agent, 2027-01-02, with Opus): run automatic checks under a
  detached tenant-scoped query key and commit `roadmaps` and `assignments`
  into the shared cache atomically rather than polling the shared list
  query directly. Polling the shared query would make Search repeat its
  spoken count (`useSaying`), blink “Nothing matches” to loading, turn
  brief offline `paused` into `"missing"`, flash lead skeletons on
  disagreement, cancel `addRoadmap`’s post-write read-back on navigation
  and let `readNow` join a pre-write read.
- **D10** (agent, 2027-01-02, with Opus): opt Search results in here
  because `STY-320` is already delivered (EPC-034 _Freshness_). Poll
  `roadmaps` and `assignments` only (letting `itemsBehind` reread changed
  or new roadmaps’ items); leave Members (`STY-297`) and filter lists
  (`STY-298`) on arrival/return/new-search/**Check now** and out of the
  5-minute warning. Remove `refetchOnWindowFocus: true` from
  `useSearchReads` and replace `"Search again to load:"` in `en.ts`/`cy.ts`.
- **D11** (agent, 2027-01-02, with Opus): use `Alert variant="warning"`
  (polite announcement) for the 5-minute alert, showing the oldest
  confirmed timestamp among shown scheduled reads (with date if not today)
  and offline wording when offline. On Search, keep changed roadmaps’ old
  items quiet for 5 minutes while retrying, but treat a newly added
  roadmap’s never-loaded items as missing data once its first read round
  fails. Trigger `refreshSession` immediately on `forbidden`/`not-found`,
  stop tight retries on `invalid-data`/`invalid-response`, and keep
  per-read initial-load recovery running even when automatic updates are
  off.
- **D12** (agent, 2027-01-02, with Opus): the ~10-second grace window runs
  its full duration even on an early attempt failure, does not restart on
  repeated tab switches, never hides an already-shown 5-minute warning
  until a check succeeds and applies only while updates are on. Disable
  TanStack Query’s default `refetchOnReconnect` on opted-in API routes so
  reconnect checks wait for and coordinate with STY-295’s session check.
- **D13** (agent, 2027-01-02, with Opus): render **Update automatically**
  as a `DropdownMenuCheckboxItem` in `ApiAccountMenu` beside Theme (shown
  only while a session is held, never in Sheets or on `AccountPage`),
  because unlike Theme its effect may not be visible on the current page.
  Sync across tabs via `storage` events with an in-memory fallback when
  storage is blocked; turning off drops any in-flight timer check, and
  turning on checks immediately across visible tabs regardless of age.
- **D14** (agent, 2027-01-02, with Opus): render the paused line as quiet
  plain small text (not a 4 px `Alert` and not a live region) with **Check
  now** first and lighter **Turn on** second. **Check now** always starts a
  fresh read (never skipped by `staleTime` or joining an older read), stays
  focusable while busy and announces its outcome politely once. Failed
  arrival/return/**Check now** checks while off report in the quiet line
  rather than showing the yellow 5-minute alert; STY-295’s expired-session
  notice replaces the line.
- **D15** (agent, 2027-01-02, with Opus): apply list changes in place,
  anchoring scroll to the focused card (or first visible card) and
  deferring commit while a pointer is pressed. Refocus a moved card or
  sidebar link by roadmap ID; when a focused roadmap disappears from the
  current view, rescue focus to **All roadmaps** (sidebar) or the family
  heading, page heading or empty-state action (page) rather than the next
  roadmap, so pressing Enter cannot open the wrong roadmap. Let checks run
  quietly behind an open **Add a roadmap** dialog without altering typed
  input.
- **D16** (agent, 2027-01-02, with Opus): extend D5 to Search’s
  `useSaying` so slow background checks never clear and re-announce the
  result count; `ChangeCountAnnouncement` absorbs background, return and
  **Check now** updates silently so the next announcement after the
  person’s own edit, save or discard gives the full current total.

## Starting point

Audited at `5395498c`.

- `NavigationFilterProvider` mounts in `WorkspaceLayout` above every tenant
  route, so `keys.list()` stays observed across in-app navigation and
  TanStack Query does not cancel an in-flight list fetch when leaving
  Roadmaps. Cancelling the shared `keys.list()` query on route leave would
  also cancel `addRoadmap`’s post-write `readBackAfterWrite` right as
  `useOpenAddedRoadmap` navigates to the new roadmap, falsely raising the
  write hold; and `write-hold/read-back.ts`’s `readNow` uses
  `queryClient.query()`, which joins an already in-flight read on that key.
  Detached checks (D9) avoid both traps.
- `useSearchReads` currently calls `useRoadmaps({ refetchOnWindowFocus: true })`
  (also mounted by `HeaderSearch`’s `InstantResults` on non-opted-in
  routes), treats any `isError` or `fetchStatus === "paused"` as `"missing"`
  even when cached data is held, and sets `states.items = "loading"`
  whenever any roadmap is behind; `useSaying` returns `""` while
  `checking` is true, which would make `Saying` re-speak after every slow
  check.
- `useRoadmapsWithLeads` returns `{ kind: "loading" }` (skeleton) for a
  roadmap whose `canEdit` and leads still disagree whenever either query is
  fetching, which would flash skeletons every minute if the shared queries
  were polled directly.
- `useRescueFocus` in `roadmap-navigation.tsx` currently observes only
  `topGroupRef` (the count/filter group), not sidebar roadmap links, family
  toggles or Roadmaps page cards.
- `components/ui/dropdown-menu.tsx` has `DropdownMenuRadioItem` but no
  `DropdownMenuCheckboxItem` (unused shadcn parts were pruned for `knip`).
- `i18n/locales/en.ts:3238` (`search.missing.description`, and its `cy.ts`
  match) reads `"Some results may be missing or out of date. Search again
to load:"`—a manual-refresh instruction to replace under S4.

## Out of scope

- Google Sheets mode (retires with `EPC-028`) and the public site.
- Non-opted-in routes: open roadmap (`STY-191`, `STY-299`), Members and
  Account (`STY-297`, including live session-permission updates for the
  **Add a roadmap** button and Search’s people read), shared lists and
  Search’s filter lists (`STY-298`), saved versions and publication review
  (`STY-300`), automated write-hold recovery (`STY-301`) and startup /
  unrecoverable empty-load support guidance (`STY-302`).
