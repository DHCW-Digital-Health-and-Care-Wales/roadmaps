# STY-295: Keep automatic checks from keeping an idle session alive

- **Status**: Proposed — owner decisions on activity, warnings, expiry and sign-out recorded in rounds 1 and 2.
- **Type**: Feature
- **Area**: Infrastructure + API + Features/UI + i18n (en + cy)
- **Epic**: [EPC-033-automatic-editor-refresh](README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

Someone who leaves the editor open and walks away still gets the normal
session timeout. Someone typing a long description or reading and scrolling
through a roadmap can keep working, even when the editor already has all the
data it needs. After a timeout, staff can keep working locally where the
editor already allows it. The editor hides their work when it learns of
sign-out elsewhere. Changing who is signed in must never pass work between
people.

## Scope

Apply ADR-018’s STY-295 amendment throughout the API editor. Review the
[session threat model](../../analysis/identity-threat-model.md), including
TM-24 and the Phase 1 reopen rule in §7, against the changed controls at
delivery. The owner records any materiality or sign-off decision.
STY-296 introduces periodic roadmap checks. Sheets and the public site stay
unchanged.

## Acceptance criteria

### S1: Automatic checks cannot keep a session alive (EPC-033 R1 Q2)

**Given** Carys last used the editor at 09:00 and the absolute limit is later than 10:00
**When** checks run every minute, including retries and follow-up reads
**Then** the editor and API still reach idle expiry at 10:00
**And** moving the pointer, returning to the tab and checking the session on
return leave that deadline unchanged.

### S2: Working without a data request counts (EPC-033 R1 Q2)

**Given** Carys is signed in and the editor has already loaded the roadmap
**When** she types, navigates, clicks, uses touch or deliberately scrolls
**Then** that interaction counts towards the 60-minute idle limit even if
the editor can respond locally or a background check is in progress
**And** neither activity nor **Stay signed in** can extend the session beyond
10 hours from sign-in.

### S3: A change of person cannot transfer work (ADR-018 Option 15, STY-109 S4)

**Given** Carys has an open form and the editor has just checked her identity
**When** Rhys signs in using a second tab before the next automatic read
**Then** the first tab cannot display or cache Rhys's data, extend his session
or send Carys's work as his, even if both belong to the same organisation
**And** on confirmed mismatch it signs itself out, discards held work and
cached data unsent and explains any loss of unsynced edits (STY-198 S2)
**And** late replies cannot restore the discarded state. Carys's private edits
already saved on the server remain hers.

### S4: Every visible editor warns about the same idle deadline (R1 Q1–Q2)

**Given** Carys has a form open in one editor window and a roadmap in
another, both using the same sign-in
**When** two minutes remain before idle expiry
**Then** each visible window shows a modal above any open dialog, even
while Carys works in another application. She must deal with it before
interacting with that editor. Clicking through to the form is impossible.
**And** a hidden tab returning with 30 seconds left shows the remaining
30 seconds immediately, unless its warning was already dismissed there.
**And** dismissing the warning does not extend the session. Using the
editor afterwards counts normally. **Stay signed in** requests more time.
**And** a confirmed extension in either window clears obsolete warnings
in both and restores Carys's place in each. A separate sign-in on her phone
keeps its own deadline.

### S5: The 10-hour limit does not interrupt typing (R1 Q3)

**Given** Carys signed in at 08:00 and is typing in a form at 17:58 with
the 10-hour limit now the next deadline
**When** the warning appears
**Then** a persistent, announced countdown offers **Sign in again** in a
new tab. She can reach it from the form without losing her text or having
focus moved as she types.
**And** neither ordinary use nor an idle extension can move the 18:00 limit.
When both deadlines coincide, show only the 10-hour warning.

### S6: Expiry leaves local work available (R1 Q4)

**Given** Carys has a roadmap open with a half-written description
**When** her session expires or she returns past the last confirmed
deadline and the server is unreachable
**Then** preserve the loaded roadmap and existing local editing in this
tab. Hide Account details and restricted member information. Pause data
checks and writes that need a live session.
**And** check the session on return and reconnect without extending it.
Distinguish a failed check from confirmed expiry. If another tab kept the
session alive, resume quietly once identity and access are confirmed.
**And** after expiry, **Sign in again** opens a new tab. Restore access
only for the same person with continued permission. Apply S3 on a change
of person and the existing disposal rules on loss of access.

### S7: Signing out elsewhere protects the other tab's work (R1 Q5)

**Given** Carys has unsynced work in one tab and no changes in a second
**When** she signs out in a third tab sharing that session
**Then** end access in all three. Sign out the clean tab and hide the
unsynced work in the first, keeping it only in that tab's memory.
**And** only Carys can recover it, by signing back in with continued access
while the tab remains open. A different person triggers S3. Nothing is
submitted or discarded on the server just because she signed out.
**And** the tab initiating sign-out retains its own confirmation before
discarding unsynced edits (STY-198 S1).

### S8: Signing back in cannot submit a waiting change (R1 Q6)

**Given** the editor needs Carys to sign in again before sending a shared
save, publication, shared list change, invitation or access change
**When** she signs back in, including in another tab
**Then** recheck her permissions and the target. Return to the form or
confirmation where still allowed and require a fresh submission. Never
substitute a different target or repeat an action with an uncertain result.
**And** safe reads, opening a dialog and eligible private sync can resume
without a second click. Reconnecting alone cannot authorise a discard.

### S9: The session controls work across the editor (R1 Q1–Q6)

**Given** someone using English or Welsh on a phone or desktop
**When** a session warning opens above another dialog or the session changes
**Then** keep the relevant controls visible and keyboard accessible, announce
meaningful changes without reading every second, and restore focus on
dismissal without submitting the underlying form.

### S10: Stay signed in needs a confirmed deadline (D2, R1 Q1–Q2)

**Given** Carys chooses **Stay signed in** with 30 seconds left
**When** the connection drops before the answer reaches her
**Then** the editor keeps counting down to the last confirmed deadline,
explains the uncertainty in the modal and checks the deadline again.
**And** she can retry while time remains. A request that never answers
cannot block her indefinitely. Reconnect checks the session without
replaying the click. An expiry race cannot navigate her away from her work.
**And** accept a confirmed extension of the same live session even if the
local clock ran out meanwhile. A stale answer cannot reverse a confirmed
session end or change of sign-in.

### S11: Confirmed idle expiry prompts once per open tab (R2 Q1)

**Given** Carys's session ends at 10:00 through inactivity
**When** the editor confirms expiry, including on her return at 10:05
**Then** replace an open idle warning in place or show a single modal above
her work, even if she dismissed the earlier warning. Offer **Sign in again**
in a new tab and **Not now**. There is no countdown or **Stay signed in**.
**And** after **Not now**, leave a persistent notice that the session ended
and syncing has stopped. Keep local work available under S6. Returning to
the tab again does not repeat this prompt for the same expiry. An action
that needs sign-in still asks for it and follows S8.

### S12: The hard limit and a failed check do not interrupt typing (R2 Q2)

**Given** Carys is typing at the 10-hour limit or the editor is offline
when the last confirmed deadline passes
**When** the countdown runs out
**Then** show a persistent notice without taking focus. Replace any open
countdown. If the editor cannot verify the session, explain that and
check again on reconnect. Do not claim expiry from a failed check.
**And** once expiry is confirmed, defer the S11 modal until she returns
to the tab or tries an action that needs sign-in. A return that already
establishes expiry shows it then. Do not stack two sign-in prompts.
**And** if the session is still live, clear the obsolete notice and show
only a warning that is still due. A confirmed sign-out takes S7 or S13
instead.

### S13: Remote sign-out or a disabled account hides the workspace (R2 Q3)

**Given** Carys has a roadmap open on her laptop
**When** the editor learns she used **Sign out everywhere** on her phone
or her account was disabled
**Then** immediately hide the workspace, stop protected reads and writes
and apply S7 to any recoverable work. **Not now** cannot reveal it.
**And** require the same person with current access before restoring any
work. Existing disposal rules on confirmed access loss and S3 on a change
of person still apply.
**And** if the laptop was offline, it checks on reconnect. Until it learns
of the change, the local view allowed by S6 may remain visible.

## Tests

Prove the stored idle and absolute deadlines against PostgreSQL, including
repeated automatic reads and writes, a refused person assertion and expiry
during extension. Update the same-origin `/me` expectations in
`test_session_idle_absolute_throttled_sliding_and_extend` and
`test_a_real_session_s_get_writes_only_its_same_origin_bookkeeping`.
Assert no activity update even outside the throttle window. Keep the
cross-site checks and test deliberate activity separately.

Use controlled time in the editor for skewed clocks, sleep
and late answers. Return with 30 seconds left and a stalled check. Verify
the countdown appears immediately and clears if another tab's extension
is confirmed. Exercise real browser tabs for shared sign-in, modal focus
over an open form and the return from sign-in. Include a description still
being typed before **Done**. A count of edits waiting to sync misses that
input. Contrast idle expiry, offline recovery, a missed sign-out in
another tab and revocation from a second device. For S7 and S13, verify
that neither the page nor the query cache contains protected server data,
nor `sessionStorage` a recent or kept search, or a person's ID (D19).
If a co-lead changes the same title while Carys is signed out, recovering
her unsynced title must still reveal the conflict. Verify that Sheets
still uses its own renewal flow.

## Decisions

- **D1** (owner, 2026-12-30, EPC-033 R1 Q2): count deliberate interaction,
  including typing, navigating, clicking, touch and scrolling. Background
  checks, their retries and follow-up reads, pointer movement and simply
  returning to a tab do not extend the session. Keep **Stay signed in**, the
  60-minute idle limit and the 10-hour absolute limit. Amend ADR-018’s
  request-based rule before enabling this behaviour.
- **D2** (agent, 2026-12-30, grilling R1, with Opus): report deliberate
  activity separately through a protected write that checks the expected
  person and session before extending idle time.
  Ordinary reads and writes are passive by default. A read-only exception
  would miss automatic private sync retries. Use server-confirmed deadlines
  across tabs and never replay offline activity on reconnect.
- **D3** (owner, 2026-12-30, grilling R1 Q1a): share one deadline across
  tabs and windows using that sign-in. Put the two-minute idle warning
  above everything in every visible editor. Reconcile on return (S4).
- **D4** (owner, 2026-12-30, grilling R1 Q2a): require interaction with
  the idle modal before returning to the editor. Dismissal alone does not
  count towards D1. A subsequent deliberate interaction does (S4).
- **D5** (owner, 2026-12-30, grilling R1 Q3a): the two-minute 10-hour
  warning stays visible and announced without taking focus. Keep new-tab
  sign-in. Refines STY-109 D6's absolute-limit dialog (S5).
- **D6** (owner, 2026-12-30, grilling R1 Q4b): retain page-specific
  visibility and local editing through expiry or an unverified deadline.
  Someone at the screen may see the loaded roadmap. Continue to withhold
  Account and restricted member details (S6).
- **D7** (owner, 2026-12-30, grilling R1 Q5a): on explicit sign-out in
  another tab, sign out clean tabs and hide unsynced work in memory for
  the same person only while its tab stays open (S7). A change of person
  still discards held work (S3).
- **D8** (owner, 2026-12-30, grilling R1 Q6a): require a new submission
  after signing back in for changes to shared data, publication or access.
  Align with version publication (STY-218 D7). Refines STY-057 D2 in API
  mode only. Safe reads and private sync can resume (S8).
- **D9** (agent, 2026-12-30, grilling R2, with Opus): check on return,
  reconnect and sign-in changes without counting them as activity. Check
  before claiming expiry. An unreachable server cannot prove sign-out.
  Distinguish confirmed sign-out from timeout even after a sleeping tab
  misses the notification. Never share work or credentials between tabs.
- **D10** (agent, 2026-12-30, grilling R2, with Opus): use bounded
  reports of deliberate input. Ignore automatic scroll, focus restoration
  and browser tab restoration. Derive remaining time from the server and
  reject stale reports even across a new sign-in by the same person.
  Reserve immediate extension for **Stay signed in** (S10).
- **D11** (owner, 2026-12-30, grilling R2 Q1a): on confirmed idle expiry,
  replace the countdown or show one modal per tab for that expiry. Offer
  **Sign in again** or **Not now**. After dismissal retain a visible notice
  and S6's local editing (S11).
- **D12** (owner, 2026-12-30, grilling R2 Q2a): at the 10-hour limit
  while typing or offline past the deadline, update the notice without
  taking focus. Check on reconnect. Show the modal only on return or a
  protected action once expiry is confirmed (S12).
- **D13** (owner, 2026-12-30, grilling R2 Q3a): extend D7 to confirmed
  remote sign-out and account disablement. Hide the workspace on discovery.
  Protect only recoverable work for the same authorised person. An offline
  device may still show loaded content until it reconnects (S13).
- **D14** (agent, 2026-12-30, final check with Opus): distinguish a
  confirmed timeout from a revoked, missing or unknown session. For the
  latter, hide work under S7 without claiming a cause or discarding it on
  that evidence alone. Revocation takes precedence over timeout. A network
  or server failure alone follows S6.
- **D15** (agent, 2026-12-30, final check with Opus): recheck an old
  deadline passively. When the warning is due, show it immediately while
  the check runs. A confirmed extension clears the obsolete warning.
  Close or Escape dismisses the idle warning only in that tab, and means
  **Not now** after expiry. An input intended for **Stay signed in** must
  never activate **Sign in again** as the dialog changes.
- **D16** (agent, 2026-12-30, final check with Opus): retain the warning
  before closing a tab would lose work, even when hidden. After **Not now**,
  explain that any unsynced edits survive only in this open tab. A clean
  tab needs no such warning.
- **D17** (agent, 2026-12-30, applying D5 and D12): use S12 at the 10-hour
  limit whether someone is typing, scrolling or reading. The notice keeps
  their place without needing to guess what they are doing. The prompt
  waits for a return or an action requiring sign-in.
- **D18** (agent, 2026-12-30, applying D7, D13 and D14): on sign-out,
  disablement or a missing or unknown session, remove the workspace from
  the page and clear cached server data. Keep only recoverable unsynced
  edits and the original values needed to detect conflicts hidden in tab
  memory. Recheck access and fetch fresh data before restoring work.
  A failed connection alone still follows S6.
- **D19** (agent, 2027-01-02, from the delivery of `STY-323`): D18 covers the
  last three searches too, which the editor keeps in `sessionStorage`
  (`features/search/recent-searches.ts`). `forgetLostRecentSearches` clears them
  once the editor shows nobody signed in, so have it cover whatever state these
  cases get. Recent searches still outlast a timeout (S6). The same goes for
  `createKeptSearch`'s `follow` (`features/search/kept-search.ts`, `STY-321`),
  which then drops a search kept through signing in, the ID of the person last
  signed in and whose results pages the tab has had open.
- **D20** (agent, 2027-01-02, from `STY-296` D7): when a person turns
  **Update automatically** off, no periodic data, session or access checks
  run (arrival, return, reconnect, **Check now**, server actions, cross-tab
  sign-in/sign-out notifications under D9/S3/S7, deadline checks under
  D15/S12, activity reports, private-sync retries, per-read initial-load
  recovery and uncertain-write read-backs continue). S13’s discovery rule
  therefore also covers a visible paused tab after remote sign-out,
  disablement or loss of access (bounded by remaining idle time only if no
  sibling tab extends the session, else the 10-hour absolute limit;
  per-roadmap assignment loss needs a data read); review `RR-13` and
  TM-26/TM-27 wording in the STY-295 threat-model review.

## Starting point

Audited at `abb5086a`. The editor's `activity: false` affects only its own
clock. Even a return check on `/me` can extend idle time. The API can update
activity during authentication, before checking the expected person on a
write. Reads skip that check. Checking identity once before a group of reads
leaves a gap if another tab changes the shared sign-in between requests.

A missing cookie, timeout and revocation all yield the same unauthenticated
response. An expired session can fail authorisation before the sign-out
handler clears the cookie. A tab cannot infer the reason from a 401 alone.
A confirmed sign-out must protect sibling tabs even when the session has
just expired. Never claim a failed **Sign out everywhere** ended other
sessions (STY-109 S3).

DEF-076 records a related race. A late `/me` can undo a newer 401 in the
editor, even though a late extension already respects that refusal.
Exercise both response orders for S10. A fresh identity check after a
new sign-in must still work.

The reconnect dialog can continue a waiting action as soon as the editor
reports a connection. Private sync separately checks the returning person
and organisation and distinguishes a paused private edit from a shared save
that the API refused. A lost response is a different case (STY-301).
