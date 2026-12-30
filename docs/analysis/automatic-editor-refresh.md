# When should the editor interrupt someone about an update?

[Try the six interactive examples](automatic-editor-refresh/compare.html) ·
[Backlog and screen inventory](../backlog/EPC-033-automatic-editor-refresh/README.md)

**Proposed starting point.** When Rhys saves a shared draft while Carys is
reading, show the new information quietly and keep her place. When she is
typing, keep her words and the version she started from. If she is about to
publish, keep the exact version she reviewed and verify the action against
the server. These are three different responses to the same incoming change.

This is an exploration for API mode. The timing, UI and session policy below
are open for discussion. No change to Sheets, the public site or stored data.

## Try the two decisions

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

Start with **A**. Base the warning on time since the last successful check of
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

Aim for **C** where independence is provable. The example only applies a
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

[ADR-018](../adr/ADR-018-sign-in-through-the-api-with-a-server-side-session.md)
counts API requests as activity. A visible unattended tab sending normal GETs
can keep pushing the 60-minute idle deadline towards the 10-hour absolute
limit. The once-per-minute throttle does not solve this.
`infrastructure/roadmaps-api/api-http-client.ts` uses `activity: false` locally.
That flag does not tell `apps/api/src/roadmaps_api/authz/policies.py` to suppress
a touch in `services/sessions.py`.

Propose an owner-approved exception for passive checks. Carry their purpose
through query, repository and HTTP client to the API, for example with a
GET-only header that can only **suppress** activity. Include retries, dependent
reads and session rechecks caused by a poll. Preserve authentication, tenant
policy and expiry. Keep the editor clock in step. Decide explicitly how
to treat user-initiated navigation sharing an
in-flight passive read. A dedicated non-touching probe alone still leaves the
follow-up GETs. Record the ADR decision and review the session threat model
before enabling periodic requests.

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

| Situation                       | Automatic response                                                                                                                                                                               | When staff need to know                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Roadmaps, sidebar, Account      | Reconcile list and assignments together. Keep search, chosen filter and focused row stable.                                                                                                      | A selected roadmap becomes unavailable or prolonged uncertainty matters.                                                                    |
| Members and shared lists        | Check active panels and affected choices. Reconcile by ID. Preserve entered names and original values. Remove restricted member details immediately on refusal, even if the session check fails. | A target vanishes, a choice is invalid or the person loses the ability to finish.                                                           |
| Open roadmap                    | Coordinate items, list, leads, organisations, choices, tags and history. Stage disruptive reorderings. Use the private-edit controller only while entitled to edit.                              | Work is at risk, access changes or a necessary conflict cannot be resolved.                                                                 |
| History and publication         | Keep selected IDs, comparison pair, position and confirmation target. Update current publication, resolved list names and history safely. Honour redaction.                                      | A newer draft can leave the review intact. A different baseline or withdrawn permission can invalidate confirmation. Recheck before acting. |
| A write may have succeeded      | Run the required scoped read-back automatically, including additional writes joining the hold. Distinguish known success with a failed read from an unknown outcome.                             | Explain a blocked action or an outcome that remains unknown. Never claim success from a coincidental match.                                 |
| Startup, sign-in and invitation | Resume safe reads on recovery. Keep invitation tokens in memory and respect a missing or spent token.                                                                                            | Identity proof, reopening a lost invitation link and deliberate write retries still need a person.                                          |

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
assess [WCAG 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html).
Where applicable, provide pause, stop, hide or frequency control. A reading
pause can defer display changes while checks continue. Never postpone access
revocation. Test in English and Welsh at narrow widths and with assistive technology.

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

| Owner choice                               | Suggested starting point                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| How current must a visible view be?        | Trial about a minute for ordinary browsing. Verify consequential actions immediately.                           |
| Which reads extend a session?              | Keep unattended checks and all their follow-ups passive. Keep deliberate activity and Stay signed in effective. |
| When should a missed check become visible? | A for delays. Trial a warning after several minutes without confirmation, earlier if blocked.                   |
| What may the editor reconcile on its own?  | C for demonstrably independent private changes. Ask on unsafe overlaps. Preserve exact publication targets.     |
| What must pause during recovery?           | Preserve existing safety holds first. Narrow only when independent work is demonstrably safe.                   |
