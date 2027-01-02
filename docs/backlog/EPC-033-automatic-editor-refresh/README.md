# EPC-033: Automatic editor refresh — keep the page current without losing work

- **Status**: Active — the shared behaviour is agreed, with details to settle per story.
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

In API mode, staff should be able to leave a roadmap open, come back and trust
what they see without pressing Refresh anywhere. A co-lead's save should show
up quietly where it is safe. Someone typing, reviewing a publication or waiting
for a save must keep their work and know exactly what they are agreeing to.
Save to the shared draft first. Offer review from the save banner and
publish only the version the lead explicitly chooses.
Check again automatically after interruptions. Ask for help only when the
editor cannot safely proceed. Keep Sheets behaviour and the public site unchanged.

## Findings

Audited at `77e12dea` on 2026-12-30. From `apps/editor/src`, run
`rg -n 'RefreshButton|roadmaps\.refresh"|onRefresh=|\.refetch\(' features -g '!*.test.*'`
and `rg -in 'refresh|load latest|retry|recheck' i18n/locales/en.ts`.

| Flow                                             | What a manual check covers                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roadmaps and sidebar                             | Roadmaps and assignments feed cards, filters and navigation. Account also reads assigned roadmaps.                                                            |
| Open roadmap                                     | Header or Manage checks the list and items, then private edits for an editor. Leads and reference choices have separate reads.                                |
| Families, categories and organisations           | Four reads including roadmaps. Usage checks and tag choices have separate lifetimes.                                                                          |
| Members                                          | Active directory, role and invitation queries plus member roadmaps. Some outcomes still instruct a page refresh.                                              |
| Saved version, comparison and publication review | Version data and current status can disagree. History and comparison choices also have read retries.                                                          |
| Recovery                                         | Private edits, publication checks and the app-wide write hold can require a fresh read to proceed. Session and invitation failures have separate retry paths. |

### F1 — A minute of freshness gives no deadline for seeing a change

`rg 'staleTime|refetchOnWindowFocus|refetchInterval' lib features` shows a
60-second stale time, focus refetch off and explicit opt-outs on snapshot
queries. An idle open view can miss another person's work. Rechecking everything
would also repeat expensive reads and trigger visible busy and error states.

### F2 — An unattended tab could keep itself signed in

From the root, `rg -n 'activity|onComeBack' apps/editor/src/infrastructure/roadmaps-api/api-{auth,http}-client.ts apps/api/src/roadmaps_api/{authz/policies,services/sessions}.py`.
The editor already checks identity on return. A normal same-origin GET can
extend server idle expiry. Suppressing the client timer update alone cannot prevent it.

### F3 — Some reads guard an irreversible choice

`rg -n 'loadLatest|readFreshRoadmap|readNow|expectedPublishedSnapshotId' features`.
Loading another tab's private edits can discard local work. A newer draft cannot
be silently substituted for a reviewed save. A write whose answer was lost can
already have taken effect. Removing the controls alone strands these flows.

### F4 — Saving and publishing together can include unseen work

In `features/roadmaps/editing`, search for `saveAndPublish` in the private edits
bar and save dialog. The shortcut can merge a co-lead’s later save into the
public version. Separate review shows the actual result before publication.

## Design

1. Replace every API-mode manual data check with automatic checks and recovery,
   including instructions to reload and retries whose only purpose is to reread data (F1, F3)—excepting
   **Check now** on the paused line (timestamped or no-timestamp initial-error variant) shown only when someone turns **Update automatically** off (STY-296 D4, D6, D8).
2. Keep routine updates quiet and keep the person's place. Explain a delay or
   ask for a choice only when work, access or a decision is at risk (F1, F3).
3. Preserve idle expiry, isolation, write safety and explicit publication intent (F2, F3).
4. Retire the combined save and publish flow in API mode. Saving never changes
   the public version. Offer review of the exact confirmed save (F4).

## Shared assumptions and contracts

### Scope and activity

Use the existing ports, authenticated client, generated API contract and scoped
caches. Stop obsolete reads and ignore late results after a person, organisation
or session change. Apply access loss as soon as the editor learns of it
(STY-296 D7). Apply ADR-018’s STY-295 amendment across screens, including when
a session resumes.

### Freshness and interruptions

Apply STY-296 D1–D8 across the editor. While **Update automatically** is on
(the default), aim for about a minute on visible screens, check on arrival,
return, reconnect and before consequential actions, keep successful checks
quiet, and warn once after five minutes without confirmation (allowing a
~10-second catch-up grace window after absence or arrival with older data)
or immediately when blocked. Staff can turn **Update automatically** off
editor-wide in the Account menu to satisfy WCAG 2.2.2 (Level A), stopping
periodic checks while showing a quiet paused line with **Check now** and
**Turn on** on opted-in pages. Short modal admin tasks hold routine automatic
data checks and commits while visibly open (keeping session/access checks and
initial-load recovery live, validating on submit and catching up on close per
STY-297 D2), whereas long-lived editing and publication review—including
publication confirmation (STY-300 D3, D5)—stay live. During publication review,
warn of a newer
shared draft in a dismissible footer. Offer to review the latest draft
while keeping the exact reviewed save publishable in place if the public
version and other checks still hold (STY-300 D1–D9). Dismissing the
footer silences it for this review. Keep the newer saves discoverable.
Search results (EPC-034, _Freshness_) follow the roadmaps list's check and reread
only the roadmaps it shows as changed, never on a timer of their own.

### Work in progress

Keep local input and its original basis separate from incoming data. Respect
existing access-loss disposal rules. A read cannot authorise a write, discard
edits, retarget a confirmation or prove which request caused the observed state.
Keep sign-in, an intentional write retry and choosing a different version distinct
from refreshing data. If automatic recovery cannot proceed, explain what
remains safe and what help is needed. Never strand someone behind a removed
Refresh control.

### Presentation

Keep the editor usable with keyboard and assistive technology, in English and
Welsh, on phone and desktop. Avoid shifting focus, resetting a view or announcing
each check. Retire each manual path with its safe replacement.

## Sequencing

STY-311 can start independently. Prefer it before STY-299, STY-300 and
STY-301 so those stories only need the separate save and publish paths.
After STY-311 deploys and CHO-111 removes the old republish option, CHO-155
retires the combined endpoint once older clients are accounted for.

Start automatic checks with STY-295 and prove the shared behaviour on
Roadmaps, its navigation and Search results in STY-296.
Limit the first automatic checks to those opted-in routes. Ignore late
answers after leaving them. Each later slice enables navigation checks on
its routes only once every consumer of the shared list there can safely
handle an update. STY-302 covers remaining routes.
After STY-296, STY-297, STY-298, STY-300 and STY-301 can proceed independently.
Prefer STY-297 before STY-191 (for passive `/me` and `AssignedLeadsPanel`’s
hold and access-loss rules), STY-308’s review layout before STY-300 and
STY-306’s **Manage** menu before STY-191. Preserve the view switch when removing **Refresh**.
Shape STY-191 and STY-299 together before enabling automatic changes on a
writable roadmap. STY-302 can start its audit early and closes the remaining
paths after the other slices. Split further at grilling if needed.

## Out of scope

- Sheets retirement belongs to EPC-028. Public-site caching is a separate contract.
- Live collaborative typing, offline write queues and automatic publication
  would change how people share or commit work.

## Related

- [Options and interactive examples](../../analysis/automatic-editor-refresh.md) and [owner decisions](../../analysis/automatic-editor-refresh.md#outcome)
- [Editor roadmap editing on the API](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- [Tenant members and invitations](../EPC-025-tenant-members-and-invitations/README.md)
