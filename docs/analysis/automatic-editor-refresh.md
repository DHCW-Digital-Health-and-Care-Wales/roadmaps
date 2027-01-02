# When should the editor interrupt someone about an update?

[Try publishing the reviewed draft](automatic-editor-refresh/publication.html) ·
[Try the six delay and editing examples](automatic-editor-refresh/compare.html) ·
[Backlog and screen inventory](../backlog/EPC-033-automatic-editor-refresh/README.md)

## Settled design

In API mode, while **Update automatically** is on (the default), update
visible screens within ~1 minute, recheck on arrival, return and
reconnect, verify consequential actions immediately, and warn once after
five minutes without confirmation (~10-second catch-up grace after absence),
clearing on recovery, or immediately when blocked. Staff can turn **Update
automatically** off editor-wide in the Account menu, stopping periodic
checks and showing a quiet paused line with **Check now** and **Turn on**;
access loss applies once learned. Keep the reader’s place and silence
routine background count speech. Only deliberate interaction extends idle
time across tabs (STY-295).

In API mode **Save to shared draft** stands alone (no split button or **Save
and publish**); publishers follow **Review the version you saved** in the
banner for that exact save.

When Rhys saves a shared draft, Carys sees it quietly while browsing. During
publication review a dismissible pinned footer names the latest save and
author where known, with intervening saves and authors accessible; dismissing
silences it for this review while keeping a link and confirmation current.
**Review latest draft** starts fresh from the top, or she can publish the
reviewed save even if a newer save arrives during confirmation (making
excluded work clear before confirming; no second click). A
changed public version still requires fresh review.

While Carys types, protect her words. Combine independent private edits
across tabs; ask about clashes at **Done** or sync, and co-lead conflicts at
shared save. If Rhys removed the item, let her recover her wording when
acting or saving. If a private copy was saved or discarded elsewhere, keep
unique work and explain once; ask about changes that cannot stand alone.
Keep unavailable selections visible, flag them on interaction or completion,
and require replacement only where needed. Preserve access controls.

Short modal admin tasks hold routine data checks while open (keeping
session/access checks live) and validate on submit, with `expectedRoleId` on
role changes; losing management rights redacts at once and explains once
confirmed. Retry private sync automatically when safe; check uncertain shared
actions automatically, keeping write restrictions. See [Outcome](#outcome).
Sheets and public site are unchanged.

## Try the first two scenarios

Open the standalone page locally. Each scenario has three approaches. On a phone,
choose **Viewport → Desktop** to fit the full desktop layout. Increase
**Zoom** and swipe across the preview for a closer look. On a wider screen,
choose **Phone** to see the narrow layout. The grey controls simulate events.
The surrounding editor and unrelated actions are static. The examples
use English and the [drafting sample](roadmap-drafting-and-publishing-ux-sample-world.md)
at two separate moments. They run in memory and contact no server.

### A delayed update

Press **Play**, or pick a time. The first check fails. While the connection is
down Rhys publishes the latest NHS Wales App draft. At 09:51 the next check
succeeds. Watch the draft marker and, on desktop, the sidebar count. Switch
list filters during the interruption. Ten minutes is an illustrative jump.

| Approach               | Benefit                                                                                          | Cost                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| A · Only after a delay | No noise on one missed check. A single message explains prolonged uncertainty and clears itself. | A reader has no exact age for a while.                                                             |
| B · Last checked       | A reader can judge age from the outset.                                                          | A healthy page always carries plumbing and even a short outage demands attention.                  |
| C · Change summary     | A returning lead can discover what changed.                                                      | Extra reading and comparison logic. The two observations cannot tell us every event or its author. |

The owner chose **A**. Base the warning on time since the last successful check of
the relevant data, not the number of individual requests that failed. If
someone tries to act before then and verification fails, explain that block
at once. With no usable data, show the problem in place and recover automatically.

### Editing in two tabs

Choose **Another item**, then **Try example text** or type a description.
Choose **Done**. Repeat with **This description**. Compare the point at which
the editor speaks up and whether it makes you confirm an unrelated edit.

| Approach                   | Benefit                                                                                 | Cost                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| A · Tell me as I type      | The other version can inform what I write next.                                         | A notice competes with the field even for a different item.          |
| B · Check when I’m done    | I can concentrate and see both changes before committing.                               | Every concurrent edit adds a decision.                               |
| C · Only ask about clashes | Separate changes pass quietly. Competing words get a choice with both versions visible. | Requires proof that applying the edit to newer private work is safe. |

The owner chose **C** where independence is provable. The example only applies a
description to one of two known items. A real implementation must retain the
original, local delta and incoming version, revalidate identities and references,
and submit against the version just checked. If that changes again, re-evaluate.
A deletion, move, cleared private copy or missing base can defeat a field-level
comparison. Hold conflicting work safely and ask before any loss. The mock-up's
alternate wording lasts only until reset or navigation. Its result panels
explain the simulation, not a proposal for routine success notifications.

[Today's private-edit recovery](scratch-and-draft-save-ux-analysis.md#settled-design)
lets **Load latest** replace unsynced work. Never automate that action. A clean
tab can adopt the other copy after verifying there is no open input, queued
write, uncertain result or unsynced work. A dirty tab needs a deliberate
resolution if safety is uncertain. The API's three-way merge handles saving
to the **shared draft**. It does not merge two private copies.

Test a lost reply to a private save even with only one tab open. The server
may have accepted the change and advanced the private version. A version
mismatch alone cannot tell us that someone edited in another tab. Compare
the actual work before retrying or asking the person to resolve a clash.
Keep discard separate. Today the same **Retry** button can repeat a discard.

### A newer draft during publication review

[Try publishing the reviewed draft](automatic-editor-refresh/publication.html).
Carys is reviewing the 09:35 draft. Rhys saves another at 09:41. Try this
while reading and again during confirmation. The example runs locally and
publishes nothing. On a phone, choose **Viewport → Desktop** to see the
wide layout. This example isolates one later save. It predates the latest
review layout and does not simulate the save dialog or browsing several
authors in History.

- **Stay on 09:35.** Dismiss the footer or keep reading. The confirmation
  names the reviewed save even after dismissal. Publishing it leaves the
  newer shared draft available for later work. A further save in this
  review updates the information without bringing back a dismissed footer.
- **Review latest draft.** Open the complete comparison from the top against
  the current public version. Before first publication, open the new full
  draft. Never carry a confirmation over to a different save.

The footer leaves the reading controls in place. Reserve room for it so it
never covers the last lines or keyboard focus. In a short window, keep the
warning in the page near the action under the usual pinning rules. If the
dialog is open, give the information there without moving focus or changing
the action under the pointer.

**Who saved it?** The roadmap list gives a save ID and revision.
`GET …/snapshots/{snapshotId}` and version history supply the save time
and a nullable author display name. Use the existing metadata lookup and
identify the author only for the matching save. No name is better than
guessing. A saved version establishes who saved it. It cannot establish
who is editing now. Private work stays private. When several people saved,
the most recent name alone can hide who made an important change.
History can show the other saves. Display names can repeat, so counting
different names does not reliably count people.

**What changes in the editor?** Today the [comparison](review-before-publishing-ux-analysis.md#settled-design)
can lose its publish action and close the dialog as soon as the latest
draft ID moves. First publication from a single saved version follows a
different path. Align both around the reviewed save and expected public
version. Recheck both before acting. `POST …/publish` already takes those
two IDs, including an explicit null for first publication. Use the editor’s
existing time precision rules to distinguish close saves. A submitted write
still requires checking its actual outcome.

A save ID fixes the version of the roadmap. Shared list names still resolve
to current labels. Honour redaction even if a save keeps the same ID. If the
reviewed content itself changed, require a fresh review without revealing
removed text. The current API guards version IDs only. An atomic check
against changed content would need an additional server precondition.

If someone publishes the reviewed version, show that it is already public.
If they publish a different version or unpublish, explain the change and
offer fresh review under STY-293 S5. A historical comparison stays read-only.
**Unpublish roadmap** still ends whichever publication is active under
STY-218 D5.

### Save first, then review

The current **Save and publish…** shortcut can merge independent co-lead
edits and publish the result, even after a co-lead unpublishes. STY-311
removes that shortcut. A draft save can still merge changes, and the lead
can review the resulting save before making it public.

The save banner and roadmap status can legitimately lead to different
versions. If Carys saves at 09:35 and Rhys saves at 09:41 before she opens
the banner link, let her review and publish 09:35 with the newer-save
warning. The roadmap status points to 09:41. The editor currently recognises
a comparison as a review only if the draft is still latest when it opens.
Carry the intent of the banner link into review and verify the save and
publication. Keep historical comparisons read-only. After an uncertain
or replayed response, never label the latest draft as Carys’s save.

Retire the combined route after the editor stops calling it. Account for
older tabs first. A missing route could be mistaken for a missing roadmap.
CHO-111 covers the separate option to republish on ordinary save. CHO-155
removes the combined route and remaining save-time publication logic.

## How similar applications do it

- [GitLab](https://docs.gitlab.com/administration/polling/) checks changing
  resources on different schedules. Its [frontend guidance](https://docs.gitlab.com/development/fe_guide/performance/)
  restricts polling to active tabs. GitLab uses a regular interval set by its
  server. Our API does not set a polling interval, so the proposal below
  spaces out client attempts after failures. [GitLab’s ETag design](https://docs.gitlab.com/development/polling/)
  illustrates why the cost of an unchanged answer matters.
- [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults)
  and [SWR](https://swr.vercel.app/docs/revalidation) keep cached results visible
  while rechecking on return and reconnect. [Targeted invalidation](https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation)
  lets a known write prompt an immediate read of affected active views.
  [Polling](https://tanstack.com/query/latest/docs/framework/react/guides/polling)
  serves a different need when a tab remains open. Each observer can own a timer,
  even when overlapping requests share one response.
- [React Query and Forms](https://tkdodo.eu/blog/react-query-and-forms) describes
  tracking the user's changes separately from server data. Here that distinction
  extends to the pending edits store, private server copy and saved versions.

## What it would take here

Audited at `77e12dea`. Paths below start at `apps/editor/src` unless stated.

### 1. Preserve expiry first

At the audited revision the API counts requests as activity. A visible
unattended tab sending normal GETs can keep pushing the 60-minute idle
deadline towards the 10-hour absolute limit. Throttling these extensions
to once a minute still leaves the session open.
`infrastructure/roadmaps-api/api-http-client.ts` uses `activity: false` locally.
That flag does not tell `apps/api/src/roadmaps_api/authz/policies.py` to suppress
a touch in `services/sessions.py`.

The [STY-295 amendment to ADR-018](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md#sty-295-amendments)
records the new interaction rule (D1).
Under D2, report activity separately from ordinary reads and writes. A header
that suppresses activity on selected GETs would miss automatic private sync
retries and any follow-up read that omitted the header. Deliberate navigation
counts even if a read is already under way or the cache is fresh. Check the
expected person and session before extending idle time. Use the server's
deadline across tabs. A return or reconnect checks the deadline without
replaying earlier interactions. A lost **Stay signed in** response calls for
a passive check of the deadline. A failed check cannot prove expiry or
sign-out. The same 401 currently covers a timeout and a revoked session.
STY-295 needs to distinguish them even if a tab missed the sign-out event.
Preserve authentication, tenant policy and expiry. Review the session threat
model before enabling periodic requests.

**Check who answered.** Today `buildRequestHeaders` asserts the person on
signed-in writes and `require_asserted_person` exempts reads. Another tab can
change the shared cookie while this one is visible, even between a successful
`/me` and the next read. A local cache key cannot verify who the API saw.
Before adding passive tenant reads, bind them to the expected person on the
server or verify the responding identity before any cache update. Test two
windows open on the same organisation as different people in succession.
Keep the existing mismatch disposal path and recheck
[TM-24](identity-threat-model.md) when settling the contract.

### 2. Reuse the query cache and check only what matters

- `lib/query-client.ts` already retries retryable reads twice. Its 60-second
  stale time controls eligibility for refetch, not an alarm. Focus refetch is
  off. Keep Sheets defaults intact. Opt in by API read type. Keep the existing
  post-write invalidations and avoid a second independent retry loop.
- On return, coordinate with `api-auth-client.ts`'s existing focus, visibility
  and restored-page session check. Coalesce rapid returns and reconnects.
  Refresh due data in the confirmed scope. Stop on expiry, sign-out or removal.
  Never let an old answer repopulate a discarded scope, including adapter caches.
- Trial one visible-tab schedule for shared data, initially **60 seconds** for
  the list and active assignments. Check focused detail dependencies according
  to their cost. Defer inactive queries until needed. Avoid one timer per card,
  tab panel or cached history page. A hidden, offline or expired tab does no
  routine polling. Keep existing expiry and sign-in flows working.
- Join compatible reads already under way. A read begun before a write cannot
  satisfy its post-write check. Cancel or fence older responses, including
  the item revision kept by the adapter. Bound stalled requests. On transient
  failures space out future attempts with a cap and jitter, honour server
  throttling and resume on reconnect. A permanent refusal or invalid response
  needs the appropriate access or support path, never a tight retry loop.

### 3. Make applying data safe for each screen

| Situation                       | Automatic response                                                                                                                                                                                                                                                                                                              | When staff need to know                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roadmaps, sidebar, Account      | Reconcile list and assignments together. Keep search, chosen filter and focused row stable.                                                                                                                                                                                                                                     | A selected roadmap becomes unavailable or prolonged uncertainty matters.                                                                          |
| Members and shared lists        | Check active views while browsing; hold routine data checks while a short management panel is open (keeping session/access checks and initial-load recovery live) and validate on submit. Preserve entered names and original values. Remove restricted member details immediately on refusal, even if the session check fails. | A target vanishes, a choice is invalid or the person loses the ability to finish.                                                                 |
| Open roadmap                    | Coordinate items, list, leads, organisations, choices, tags and history. Stage disruptive reorderings. Use the private-edit controller only while entitled to edit.                                                                                                                                                             | Work is at risk, access changes or a necessary conflict cannot be resolved.                                                                       |
| History and publication         | Keep selected IDs, comparison pair, position and confirmation target. Update current publication, resolved list names and history safely. Honour redaction.                                                                                                                                                                     | Warn about a newer draft and offer to review it. A different baseline or withdrawn permission can invalidate confirmation. Recheck before acting. |
| A write may have succeeded      | Run the required scoped read-back automatically, including additional writes joining the hold. Distinguish known success with a failed read from an unknown outcome.                                                                                                                                                            | Explain a blocked action or an outcome that remains unknown. Never claim success from a coincidental match.                                       |
| Startup, sign-in and invitation | Resume safe reads on recovery. Keep invitation tokens in memory and respect a missing or spent token.                                                                                                                                                                                                                           | Identity proof, reopening a lost invitation link and deliberate write retries still need a person.                                                |

Three traps for delivery:

- `roadmap-detail-page.tsx` fans out beyond the roadmap list.
  `use-roadmap-scratch-sync.ts` checks list and items before reconciliation.
  A shared list refresh can affect an open detail page even before detail polling
  is enabled. Guard every observer first or confine the initial trial to the list route.
- `snapshot-queries.ts` opts out of polling. In `compared-pair.tsx` even
  `isFetching` affects publication verification. Keep a consistent verified pair
  during routine checks and preserve [the review contract](review-before-publishing-ux-analysis.md#settled-design).
  A generic busy spinner, disappearing action or error banner on every check
  would make the editor harder to use.
- `write-hold/read-back.ts` reads specific resources under their original
  tenants. Drive that recovery directly. Respect the existing replay allow-list.
  Private sync **Retry** can issue a write or discard. A failed read, a lost
  write response and a new user instruction require different handling.

**Accessibility.** Preserve focus, scroll anchors, expanded panels, keyboard
selection and text composition. Announce a meaningful problem once, close to
the affected work. For visible time-driven changes alongside other content,
meet [WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)
through the editor-wide **Update automatically** setting (STY-296 D4, D6–D8):
turning it off stops periodic checks and offers a quiet paused line with
**Check now** and **Turn on**, and access loss applies as soon as the editor
learns of it (arrival, return, reconnect, action or STY-295 deadline check).
Test in English and Welsh at narrow widths and with assistive technology.

### 4. Measure before adding infrastructure

Two reads per minute across 100 visible tabs would add about **3.3 requests
per second** on average before retries or writes. This is illustrative, not a
traffic estimate. Measure payload, database work, concurrent tabs behind one
IP, bursts on return, time to see a change and failures under edge limits.
Compare unchanged checks with the cost of fetching multiple history pages or
large tag lists. Record counts and latency without sensitive content.

`apps/api/src/roadmaps_api/routes/roadmaps.py` already exposes revision,
latest snapshot, publication, permissions and `hasScratch`. That boolean cannot
detect a change from one private version to another. Private writes do not
advance shared history. Access, assignments, list changes and redaction need
independent coverage. A single roadmap revision is insufficient.

Prove the difficult cases with controlled time and two sessions. Test an idle
hour with polls, return during a tenant or person change, a late pre-write GET,
a transient failure, prolonged offline use, simultaneous edits, permission
loss, a different publication during confirmation and a joined write hold.
Include a whole-editor search for refresh instructions and data-only retries
in both languages, plus a Sheets regression check.

## Options and recommendation

| Approach                                                  | What it buys                                                             | Limitation here                                                                                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Return, reconnect and known writes only                   | Little extra traffic. Useful first increment.                            | Never discovers a co-lead's save in a continuously visible tab.                                                                                        |
| Add selective visible polling on existing reads           | Works across people and devices with existing query and HTTP boundaries. | Needs passive activity handling, safe consumers and a measured request budget.                                                                         |
| Poll a small authorised change summary                    | Reduces unchanged payloads and fan-out if reads are expensive.           | New generated contract and correctness burden across independent scopes. Keep personalised responses private and `no-store`.                           |
| Push invalidations using server-sent events or WebSockets | Faster awareness if seconds matter.                                      | Requires connection lifecycle, multi-instance distribution, reauthorisation and catch-up. WebSocket routes conflict with ADR-019's current allow-list. |

**Recommend selective polling with event-driven checks.** Pilot Roadmaps after
resolving expiry. Keep the option of a change summary if measurements justify
it. A same-browser tab signal can speed things up later but cannot reach other
people or devices. Avoid a new transport, a global refetch switch and any
assumption that the browser will cache authenticated responses under ADR-020.

## Decisions needed

The epic-level choices are settled. Shape the details with each story.

| Story               | Detail to settle                                                               |
| ------------------- | ------------------------------------------------------------------------------ |
| STY-298             | Dependent shared-list choices in open forms.                                   |
| STY-191 and STY-299 | Recovering wording that depends on a removed item.                             |
| STY-300             | Presenting multiple authors and the reviewed version label.                    |
| STY-301 and STY-302 | What staff can do when a result cannot be established or reads cannot recover. |

## Outcome

On 30 December 2026 the owner settled the first round for
[EPC-033](../backlog/EPC-033-automatic-editor-refresh/README.md).
The stories record the decisions. The work remains at the planning stage.

- STY-295 D1 covers deliberate activity (Q2) and the required ADR-018 amendment.
- STY-296 D1–D2 cover timing and quiet updates (Q1, Q3, Q4, delay example **A**).
- STY-300 D1 adds the warning and choice to switch during publication review (Q3).
- STY-299 D1–D2 cover two tabs (Q5, editing example **C**) and private retries (Q7).
- STY-301 D1 covers restrictions and recovery after an uncertain write (Q6).
- STY-191 D3 protects work on a removed item (Q8).

In round two on 30 December 2026 the owner chose the following.

- STY-300 D2–D3 cover the dismissible footer (Q1, **B** with dismissal),
  the fresh review (Q2) and direct publication of the reviewed save even
  after another save (Q3). D4 describes how this extends STY-293.
- STY-299 D3 covers work left in one tab after another clears the private copy (Q4).
- STY-298 D1 covers a selection that becomes unavailable during editing (Q5).

In round three on 30 December 2026 the owner chose the following.

- STY-300 D5–D7 cover dismissal for this review, credit for later saves and
  publication without another prompt when the final check finds a newer draft
  (Q1–Q3). D8 covers arrival from the save banner.
- STY-311 D1 retires **Save and publish** in API mode (Q4, **C**). CHO-155
  tracks the subsequent API cleanup.

On 30 December 2026, STY-295 D2 separated activity from data requests.
The owner settled the following in STY-295 round one, recorded in ADR-018.

- D3–D5 (Q1–Q3) share the deadline across tabs, put the idle modal above
  open work and keep keyboard focus during the 10-hour warning.
- D6–D7 (Q4–Q5) preserve local editing on expiry but hide unsynced work
  after sign-out in another tab. A different person never inherits it.
- D8 (Q6) requires fresh submission of shared, public and access changes
  after sign-in. Safe private sync and reads can resume.

In STY-295 round two the owner settled expiry and remote sign-out.

- D11 (Q1) gives each open tab one modal on confirmed idle expiry. **Not
  now** leaves the notice and existing local editing available.
- D12 (Q2) defers the modal while typing at the 10-hour limit or offline
  past the deadline. Recheck on reconnect without extending idle time.
- D13 (Q3) hides the workspace as soon as the editor learns of remote
  sign-out or account disablement. An offline device may still show
  loaded content until it reconnects.

On 2 January 2027 the owner settled STY-311 in two rounds (D3–D4).

- D3 labels the post-save banner link **Review the version you saved**
  (`Adolygu'r fersiwn a gadwoch chi`) across published and unpublished
  states and keeps the banner quiet when a co-lead saves a newer draft.
- D4 keeps the **Saved to shared draft** confirmation when what is public
  changes, updating the sentence accurately and dropping the link only
  when the saved version is no longer latest and a different version has
  been published since.

On 2 January 2027 the owner settled STY-296 in three rounds (D3–D8).

- D3 adds a ~10-second catch-up grace window on return, wake-up (including
  brief offline wake-ups) and arrival when cached data is over five minutes
  old.
- D4, D6 and D8 add an editor-wide **Update automatically** checkbox in the
  Account menu (WCAG 2.2.2 Level A); while off, opted-in pages show a quiet
  paused status line with **Check now** and a lighter **Turn on** button.
- D5 silences `ChangeCountAnnouncement` on background and return checks,
  speaking count changes only after the person's own edits, saves or
  discards (refining STY-219 D6).
- D7 stops periodic data, session and access checks while **Update
  automatically** is off (keeping arrival, return, reconnect, **Check now**,
  action, cross-tab sign-in/sign-out, STY-295 deadline, activity-report,
  private-sync, initial-load recovery and write-hold read-back checks),
  amending ADR-018 (`RR-13`) and accepting that an unattended visible paused
  tab discovers remote sign-out, disablement or loss of access when a
  continuing check succeeds.

On 2 January 2027 the owner settled STY-297 in two rounds (D2–D4).

- D2 holds automatic data checks and commits while a short management panel or
  confirmation dialog is visibly open, keeping passive `/me` and session checks
  live, letting the server settle rare data races on submit and catching up on
  close (with the ~10-second grace if held open over five minutes).
- D3 adds an optional `expectedRoleId` precondition (`409 member.conflict`) to
  `PATCH …/members/{personId}` so a held `Manage member` panel cannot silently
  overwrite another Admin’s concurrent role change (`STY-169 D7`).
- D4 redacts restricted data and closes any open management panel/dialog at
  once on loss of `members:manage` (or `canManageLeads` in `STY-191 D6`),
  showing `"Checking your access…"` while verifying a `403` and a dismissible
  warning once confirmed (via `/me` for `members:manage`, and agreed fresh
  `roadmaps` + `assignments` reads alongside `/me` for `canManageLeads`)—even
  to someone only browsing, moving focus only if a panel or dialog was closed
  under them.
