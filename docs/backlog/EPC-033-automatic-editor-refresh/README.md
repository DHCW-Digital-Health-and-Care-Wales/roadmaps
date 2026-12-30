# EPC-033: Automatic editor refresh — keep the page current without losing work

- **Status**: Needs grilling — agree how fresh each view needs to be and when a change needs attention.
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-015, ADR-017, ADR-018, ADR-019, ADR-020

## Summary

In API mode, staff should be able to leave a roadmap open, come back and trust
what they see without pressing Refresh anywhere. A co-lead's save should show
up quietly where it is safe. Someone typing, reviewing a publication or waiting
for a save must keep their work and know exactly what they are agreeing to.
Check again automatically after interruptions. Ask for help only when the
editor cannot safely proceed. Keep Sheets behaviour and the public site unchanged.

## Owner decisions waiting

- How long may a visible screen lag, and what counts as activity when the editor checks it?
- When does old information become misleading enough to flag, even if the person is only reading?
- When someone edits in two tabs, which changes can the editor safely combine without asking?

## Findings

Audited at `77e12dea` on 2026-12-30. From `apps/editor/src`, run
`rg -n 'RefreshButton|roadmaps\.refresh"|onRefresh=|\.refetch\(' features -g '!*.test.*'`
and `rg -in 'refresh|load latest|retry|recheck' i18n/locales/en.ts`.

| Flow                                             | What a manual check covers                                                                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Roadmaps and sidebar                             | Roadmaps and assignments feed cards, filters and navigation. Account also reads assigned roadmaps.                                                            |
| Open roadmap                                     | Header or More checks the list and items, then private edits for an editor. Leads and reference choices have separate reads.                                  |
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

## Design

1. Replace every API-mode manual data check with automatic checks and recovery,
   including instructions to reload and retries whose only purpose is to reread data (F1, F3).
2. Keep routine updates quiet and keep the person's place. Explain a delay or
   ask for a choice only when work, access or a decision is at risk (F1, F3).
3. Preserve idle expiry, isolation, write safety and explicit publication intent (F2, F3).

## Shared assumptions and contracts

### Scope and activity

Use the existing ports, authenticated client, generated API contract and scoped
caches. Stop obsolete reads and ignore late results after a person, organisation
or session change. Respect access loss immediately. Any exception to ADR-018's
activity rule needs owner agreement and a recorded decision before rollout.

### Work in progress

Keep local input and its original basis separate from incoming data. Respect
existing access-loss disposal rules. A read cannot authorise a write, discard
edits, retarget a confirmation or prove which request caused the observed state.
Keep sign-in, an intentional write retry and choosing a different version distinct
from refreshing data.

### Presentation

Keep the editor usable with keyboard and assistive technology, in English and
Welsh, on phone and desktop. Avoid shifting focus, resetting a view or announcing
each check. Retire each manual path with its safe replacement.

## Sequencing

Start with STY-295 and prove the shared behaviour on Roadmaps in STY-296.
Limit the first automatic checks to the Roadmaps route, including its
navigation. Ignore late answers after leaving it. Each later slice
enables navigation checks on its routes only once every consumer of the
shared list there can safely handle an update. STY-302 covers remaining routes.
After STY-296, STY-297, STY-298, STY-300 and STY-301 can proceed independently.
Shape STY-191 and STY-299 together before enabling automatic changes on a
writable roadmap. STY-302 can start its audit early and closes the remaining
paths after the other slices. Split further at grilling if needed.

## Out of scope

- Sheets retirement belongs to EPC-028. Public-site caching is a separate contract.
- Live collaborative typing, offline write queues and automatic publication
  would change how people share or commit work.

## Related

- [Options and interactive examples](../../analysis/automatic-editor-refresh.md)
- [Editor roadmap editing on the API](../EPC-027-editor-roadmap-editing-on-the-api/README.md)
- [Tenant members and invitations](../EPC-025-tenant-members-and-invitations/README.md)
