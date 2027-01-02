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

Establish the shared API-mode detached automatic-check mechanism and the editor-wide **Update automatically** preference in `features/` and `components/ui/`, and opt in the **Roadmaps** page (`/$tenantSlug/`), its sidebar navigation while on opted-in routes, and **Search results** (`/$tenantSlug/search`, since `STY-320` is already delivered). Retire **Refresh** and data-only **Retry** controls on Roadmaps in API mode and replace Search’s manual-refresh copy in English and Welsh (`i18n/`). Review the [session threat model](../../analysis/identity-threat-model.md), including `RR-13` and the Phase 1 reopen rule in §7, against the changed controls at delivery; before enabling behind shared corporate NAT, confirm the private Cloud Armor per-IP throttle threshold (`EPC-023`, `ADR-020`) against expected concurrent tabs and return bursts; the owner records any materiality, threshold or sign-off decision. Keep other routes isolated until their own EPC-033 stories opt them in, and leave Google Sheets mode and `apps/api/` unchanged.

## Acceptance criteria

### S1: Roadmaps, navigation and Search results stay current within about a minute (EPC-033 R1 Q1, Q3; D1, D9, D10)

**Given** a connected API-mode member with **Update automatically** on, viewing Roadmaps (`/$tenantSlug/`) or Search results (`/$tenantSlug/search`) in a visible tab
**When** a colleague adds, edits, saves, publishes, unpublishes or removes a roadmap, or changes assigned leads
**Then** the editor checks `roadmaps` and `assignments` automatically about every minute (with jitter) and applies changes quietly in place—updating cards, counts, assigned leads, change cues and the navigation sidebar together with no routine success banner, highlight or lead-skeleton flicker
**And** on Search results, only roadmaps whose `savedRevision` increased or that were newly added have their items reread through each roadmap’s own read (never polling all organisation items), and removed roadmaps are dropped
**And** hidden or offline tabs run no periodic timer.

### S2: Arrival, return and reconnect catch up with a 10-second grace window (D1, D2, D3, D12)

**Given** a connected API-mode member on Roadmaps or Search results whose cached scheduled data is stale (including 1–5 minutes old or more than five minutes old)
**When** the member arrives on the page, returns to a hidden or sleeping tab (including a laptop briefly reporting offline while Wi-Fi reconnects), or reconnects after losing connectivity
**Then** the editor coordinates with STY-295’s passive session check (without racing it through duplicate reconnect refetches) and runs a catch-up check of `roadmaps` and `assignments` (whether **Update automatically** is on or off), honouring any active `429` rate-limit backoff and applying a short jittered spread on reconnect catch-up so tabs behind one shared IP do not burst simultaneously
**And** while **Update automatically** is on and cached data is more than five minutes old, it stays quiet during one catch-up grace window of about 10 seconds before showing the five-minute warning—running that full window even if an early attempt fails, never restarting it on rapid tab switches and never hiding a five-minute warning already on screen until a check succeeds
**And** if the catch-up check succeeds within the grace window, no warning flashes.

### S3: Prolonged failure warns once after five minutes and clears on recovery (EPC-033 R1 Q4; D2, D11)

**Given** usable Roadmaps or Search results data is already on screen and **Update automatically** is on
**When** automatic checks of `roadmaps`, `assignments`, or a changed roadmap’s follow-up Search items fail repeatedly (including transient network errors, 5xx or 429 throttling)
**Then** the editor spaces retries with bounded backoff, jitter and `Retry-After` handling, stays quiet for five minutes from the oldest unconfirmed data’s last confirmed check (for a changed roadmap’s Search item reread, measured from when that roadmap was first seen to be behind or from its last confirmed item read), and then shows one polite `warning` alert (with no **Retry** button) naming that timestamp (adding the date when not today, and noting offline when the browser is offline)
**And** failing `roadmaps`, `assignments` and Search item rereads combine into one alert showing the oldest timestamp; a Search item-reread warning survives later successful list checks and clears only when the pending item rereads succeed; Search reads not polled here (people and filter lists) never trigger the five-minute age warning
**And** the warning clears automatically once all affected data confirms and never stacks over an expired-session notice.

### S4: Missing data, access refusals and permanent errors surface immediately without data-only Retry (D2, D10, D11)

**Given** an API-mode member on Roadmaps or Search results
**When** an initial load fails with no usable data yet (initial `roadmaps`, initial `assignments` once roadmaps loaded, a never-loaded Search read, or a newly added roadmap’s first item read on Search), or any check receives an access refusal (`forbidden` / `not-found`) or permanent contract error (`invalid-data` / `invalid-response`)
**Then** Roadmaps has no **Refresh** button and no data-only **Retry** buttons, and Search replaces `"Search again to load:"` in English and Welsh
**And** transient missing-data failures show the problem immediately in place (never claiming “Nothing matches” on Search while a new roadmap’s items are unread) and retry automatically with backoff and on reconnect/return
**And** `forbidden` and `not-found` trigger an immediate session check rather than waiting five minutes, and `invalid-data` / `invalid-response` stop tight retries without promising automatic recovery.

### S5: Editor-wide Update automatically setting in the Account menu (grilling R1 Q2a; D4, D13)

**Given** an API-mode member holding a session (connected or expired)
**When** they toggle **Update automatically** in the header’s Account menu (or another tab changes it)
**Then** the ticked **Update automatically** checkbox item sits beside Theme in the Account menu (including while viewing `/account`, not duplicated in the Account page body, omitted when signed out and absent in Google Sheets mode), defaults to on, is remembered on this device in `localStorage` as a plain flag with no person or tenant identifier (any missing or unreadable value defaulting to on), syncs across open tabs in the same browser and falls back to in-memory for the visit if browser storage is blocked
**And** turning it off immediately stops periodic timers and cancels any timer-started check in flight
**And** turning it back on while connected immediately triggers a catch-up check on visible opted-in tabs regardless of data age—honouring any active `429` rate-limit backoff, applying a short jittered spread across sibling tabs and using S2’s 10-second grace if data is over five minutes old—and restarts the ~1-minute timer; while the session is expired, the preference saves and syncs without running protected reads or timers until identity and access are confirmed (`STY-295` S6).

### S6: Quiet paused status line, Check now, Turn on and no periodic checks while off (grilling R2 Q1a, Q2b, R3 Q1a; D6, D7, D8, D14)

**Given** **Update automatically** is turned off in API mode on Roadmaps or Search results
**When** the member views the page, uses the paused status line, or their session reaches its deadline while paused
**Then** no periodic data, session or access checks run (while arrival, return, reconnect, explicit search, **Check now**, actions needing the server, cross-tab sign-in/sign-out notifications under `STY-295` D9/S3/S7, deadline checks under `STY-295` D15/S12, activity reports, private-sync retries, per-read initial-load recovery and uncertain-write read-backs continue—so while online, a paused, untouched visible tab whose session was revoked remotely hides its workspace and clears cached data once the deadline check succeeds, while offline or failed deadline checks wait for reconnect per `STY-295` S6/S12/S13)
**And** while connected, a quiet plain-text paused status line appears immediately on the page (“Automatic updates are off. Last checked at 09:40.”, using the oldest confirmed check across `roadmaps`, `assignments` and any behind Search items, or “Couldn’t check. Last checked at 09:40.” if an arrival, return or **Check now** read fails; when no data has loaded yet, its no-timestamp variant “Automatic updates are off.” sits beside the error panel) with a small secondary **Check now** button first and a visually lighter **Turn on** button (accessible name “Turn on automatic updates”) beside it—never shown while automatic updates are on, and replaced by STY-295’s notice once the session ends
**And** **Check now** starts a fresh read superseding (never stacking on) an older in-flight timer, arrival or return check—while ignoring repeated activation when a **Check now** read is already in flight (preventing held-Enter bursts)—respects an active `429` rate-limit backoff (explaining the brief wait rather than bypassing throttling), stays in place and focusable while busy and announces its outcome once politely
**And** **Turn on** re-enables automatic updates across open tabs, triggers an immediate check when connected (honouring active `429` backoff), removes the line and moves focus cleanly via `useRescueFocus`.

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
**Then** the check runs under a detached query key extending `tenantQueryKey` / `authScopedQueryKey` (so sign-out and person mismatch remove it from cache, while ordinary session expiry cancels in-flight checks and marks them stale without dropping held data—and commit fencing ensures no late reply commits after expiry) and commits `roadmaps` and `assignments` into the shared cache atomically only if the route is still opted in, the person, session and tenant are unchanged, no shared read, write or write hold is under way, and the cached objects match what the check started from
**And** leaving Roadmaps or Search results cancels the detached check without cancelling an in-flight post-write read-back (such as `addRoadmap`’s) or flipping `isFetching` under an open detail page or publication review
**And** typing in the header search box on a non-opted-in route runs only its explicit search read, never enabling periodic polling or window-focus refetches of `roadmaps` there.

### S10: English, Welsh, responsive layouts and Google Sheets mode hold (D4, D6, D8)

**Given** English (`en`) and Welsh (`cy`), light and dark themes, phone (320 px) and desktop viewports, and both API and Google Sheets builds
**When** staff use Roadmaps, the Account menu, the paused line and Search results
**Then** every new label, warning, paused line, button and announcement has natural Welsh copy (reviewed with `copywriter-slim`), wraps cleanly at 320 px with zero horizontal overflow or axe violations and satisfies keyboard navigation and focus-fill/focus-ring rules
**And** Google Sheets mode keeps its existing **Refresh** button, **Retry** buttons, error states, `ChangeCountAnnouncement` behaviour and Account menu (without **Update automatically**) unchanged.

## Tests

Follow `apps/editor/AGENTS.md` seams, lowest first:

- **Scheduler / detached-check hook & preference store unit tests** (controlled fake timers): ~60 s visible-only polling with jitter, jittered reconnect/Turn-on catch-up, hidden/offline pause, bounded timeout, exponential backoff + cap + `Retry-After` on 429, permanent-error stop, 10 s grace window (full duration on early failure, survives rapid tab switches without restarting, never hides an already-shown 5 m warning), detached-commit fencing (route leave, person/session/tenant change, session end, cleared cache, overlapping write, active write hold, changed cache object), `authScopedQueryKey`/`tenantQueryKey` disposal, cross-tab `storage` sync, plain no-ID storage value with unreadable fallback to on, and blocked-storage fallback.
- **Component & page tests** (`roadmaps-page`, `roadmap-navigation`, `search-page`, `account-menu`, `change-count-announcement`):
  - No **Refresh** / **Retry** on Roadmaps in API mode; **Refresh** / **Retry** preserved in Sheets mode.
  - One failed check stays quiet; 5-minute combined warning shows older timestamp (date when earlier day, offline copy when offline) and clears on recovery; on Search, when list checks keep succeeding while one changed roadmap’s item reread fails for five minutes, the warning appears, survives later list successes and clears only once that item reread succeeds; never stacks over expired session; `forbidden`/`not-found` triggers immediate session check.
  - **Update automatically** off: no periodic data, session or access reads (while STY-295 deadline checks, cross-tab sign-in/sign-out notifications, activity reports, private-sync retries and arrival/return/reconnect/initial-load recovery continue); paused, visible, untouched tab whose session was revoked remotely hides its workspace and clears cached data when the online deadline check succeeds (and after a failed/offline deadline check followed by reconnect, plus membership removal right before ordinary expiry); initial-load failure shows the no-timestamp paused line with **Check now** and **Turn on**; **Check now** works 30 s after the last check, supersedes an older timer/arrival/return read without stacking, ignores repeated activation while a **Check now** read is already in flight, and respects active 429 backoff; **Turn on** and local/cross-tab toggles also respect active 429 backoff, check immediately once clear and rescue focus; turning off cancels an in-flight timer check; toggling on (locally or from another tab) while the session is expired saves the preference without starting protected reads until sign-in is confirmed; paused tab with a sibling extending the session and a revoked roadmap assignment discovers access loss on the next data read.
  - Slow background check on Search says nothing; `ChangeCountAnnouncement` stays silent on background/return/**Check now** and speaks the full total after a local edit; lead-disagreement card does not flash a skeleton on routine checks; newly added roadmap’s failed item read blocks “Nothing matches”.
  - Disruptive list updates: pointer-down deferral, scroll-anchor preservation, refocus by ID across family move, safe landmark focus rescue (**All roadmaps** / family or page heading / empty-state action) when a focused roadmap vanishes, and intact **Add a roadmap** form input + post-add navigation read-back without false write hold.
- **E2E (`apps/editor/tests/e2e/api/` and Sheets regression)**: API-mode Roadmaps and Search results quiet update, **Update automatically** toggle across tabs with **Check now** and **Turn on**, 320 px Welsh layout with zero overflow/axe violations, and Sheets mode regression confirming Refresh/Retry and Account menu stay unchanged.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q1, Q3): aim to show changes on visible screens within about a minute, catch up on return and reconnect, keep routine updates quiet and verify consequential actions against server state.
- **D2** (owner, 2026-12-30, EPC-033 R1 Q4): warn once after five minutes without a successful check of the affected data, clear on recovery and explain a blocked action immediately.
- **D3** (owner, 2027-01-02, grilling R1 Q1a): allow a ~10-second catch-up grace window on arrival, return or wake-up (including brief offline wake-ups) when cached data is over five minutes old before warning. Changes: S2.
- **D4** (owner, 2027-01-02, grilling R1 Q2a): add one editor-wide API-mode **Update automatically** setting (on by default, per-device, in the Account menu beside Theme) for WCAG 2.2.2 (Level A), stopping only periodic timers. Adds: S5, S6.
- **D5** (owner, 2027-01-02, grilling R1 Q3a): silence `ChangeCountAnnouncement` for background and return checks, speaking count changes only after the person’s own edits, saves or discards. Refines STY-219 D6. Adds: S8.
- **D6** (owner, 2027-01-02, grilling R2 Q1a): while **Update automatically** is off, show a quiet paused line immediately on opted-in pages with **Check now** beside it (never while on). Amends EPC-033 Design 1, EPC-034 _Freshness_ and STY-302. Changes: S6.
- **D7** (owner, 2027-01-02, grilling R2 Q2b & R3 confirmation): while **Update automatically** is off, stop periodic data, session and access checks; keep arrival, return, reconnect, **Check now**, server actions, cross-tab sign-in/sign-out events, STY-295 deadline checks, activity reports, private-sync retries, initial-load recovery and uncertain-write read-backs. Amends ADR-018 (`RR-13`). Changes: S6.
- **D8** (owner, 2027-01-02, grilling R3 Q1a): place a visually lighter **Turn on** button (accessible name “Turn on automatic updates”) beside **Check now** on the paused line instead of a prose tip, for one-click reversal and clean 320 px Welsh wrapping. Changes: S6.
- **D9** (agent, 2027-01-02, with Opus): run checks under a detached key extending `tenantQueryKey`/`authScopedQueryKey` and commit `roadmaps` and `assignments` atomically, over polling shared queries directly, avoiding Search speech/loading flicker, lead-skeleton flash, session-disposal leaks and write/read-back cancellation races.
- **D10** (agent, 2027-01-02, with Opus): opt Search results in here (`STY-320` is archived) for `roadmaps` + `assignments` (triggering `itemsBehind`), leaving Members (`STY-297`) and filter lists (`STY-298`) out of the timer and 5-minute warning; drop `refetchOnWindowFocus` in `useSearchReads` and replace `"Search again to load:"`.
- **D11** (agent, 2027-01-02, with Opus): use polite `Alert variant="warning"` with the oldest confirmed timestamp (plus date if earlier, and offline wording when offline); treat a newly added roadmap’s failed first Search item read as missing data; check session at once on `forbidden`/`not-found`; stop tight retries on `invalid-data`/`invalid-response`.
- **D12** (agent, 2027-01-02, with Opus): run the ~10 s grace window in full even on early failure, without restarting on rapid tab switches or hiding an existing 5-minute warning, and only while updates are on; disable TanStack `refetchOnReconnect` only on `roadmaps` and `assignments` on opted-in API routes (keeping unpolled Search reads’ reconnect refresh intact) to avoid racing STY-295.
- **D13** (agent, 2027-01-02, with Opus): use `DropdownMenuCheckboxItem` in `ApiAccountMenu` beside Theme (session-held only, kept on `/account`, not duplicated in the Account page body, absent in Sheets), stored in `localStorage` as a plain flag (no person/tenant ID; unreadable defaults to on) and synced via `storage` events; while expired, saving defers reads until sign-in is confirmed.
- **D14** (agent, 2027-01-02, with Opus): render the paused line as quiet small text (not a 4 px `Alert` or live region, with a no-timestamp variant on initial-load failure); **Check now** supersedes older timer/arrival/return reads (ignoring repeated activation while busy), **Check now** and **Turn on** respect active 429 backoff, failed off-mode checks report inline and STY-295’s notice replaces the line on expiry.
- **D15** (agent, 2027-01-02, with Opus): apply list updates in place, anchoring scroll to the focused or first visible card, deferring commit during pointer-down, refocusing moved cards/links by ID, and rescuing removed focused items to **All roadmaps** or a page/family heading (never an adjacent roadmap).
- **D16** (agent, 2027-01-02, with Opus): silence Search’s `useSaying` on background checks alongside D5; `ChangeCountAnnouncement` absorbs background, return and **Check now** changes silently so the next announcement after a local edit gives the full current total.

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
