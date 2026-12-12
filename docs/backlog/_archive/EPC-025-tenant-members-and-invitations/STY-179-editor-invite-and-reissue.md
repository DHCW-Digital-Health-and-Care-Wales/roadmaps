# STY-179: Invite a member and share or reissue their link

- **Status**: Done — Admins can invite a colleague, copy the link or a signed message and replace a link
- **Type**: Feature
- **Area**: Domain + Infrastructure + Features/UI + i18n (en + cy) + E2E
- **Epic**: [EPC-025-tenant-members-and-invitations](../../EPC-025-tenant-members-and-invitations/README.md)
- **Depends on**: STY-110 (hard), STY-178 (hard, Done), `members-and-assignments-ux-analysis` (hard, settled)
- **Binding ADRs**: ADR-002, ADR-008, ADR-010, ADR-018 §Getting in; ADR-019 §What
  members and assigned leads may do, §Keeping access current
- **Suggested model**: Opus — session boundaries and member privacy
- **Delivered**: _(PR link in merge history)_

## Summary

Admins can invite a colleague, copy the one-time link or a message, and reissue
pending or expired invitations.

## Scope

Extend the directory with roles, provider validation, pending and expired rows,
platform restrictions, invite and reissue. Include replay, token clearing, clipboard
fallback, optional bilingual message and compact checkbox. Extract the full-stack
redemption helper and prove invite → copy → redeem → directory and reissue. Leave
revoke and dismiss for STY-113. Cover the new states in English and Welsh, including
keyboard, axe, phone reflow and session expiry. Keep FakeApi read-only.

## Acceptance criteria

### S2: Tenant Admins invite a new user and copy the one-time link ✅

**Given** a signed-in Tenant Admin (`members:manage`) on the Members & Invitations page
**When** they open "Invite a member", enter a colleague's email address, select a role
(e.g. Product Lead, Viewer or Admin) and submit
**Then** the API creates the invitation and the UI prominently displays the one-time
invitation link with a working "Copy link" button (and a selectable read-only field
fallback), stating clearly that the link is shown once, expires in seven days, and works
only for that email address
**And** the new pending invitation appears in the Pending invitations list (showing
email, role, inviter and expiry, never the raw token again)

### S5: Accessible English and Welsh states (owner sizing split) ✅

**Given** desktop and phone layouts in English and Welsh
**When** the new surface loads, is empty, fails, or the session expires
**Then** the applicable states follow the agreed prototype, with keyboard focus managed,
session recovery, DHCW tokens, complete English and Welsh copy and zero axe violations.

## Decisions

- **D1** (owner, 2026-12-12, sizing split): Takes S2 verbatim from
  [STY-113](../../EPC-025-tenant-members-and-invitations/STY-113-editor-members-and-invitations-management.md#decisions). Its D5–D13
  and D15–D18 govern this scope.

## Delivery

### Departures

- One tenant-keyed mutation handles both ways to issue a link. Only its status enters
  the mutation cache. The panel holds the link locally, resets the mutation on close
  and unmount, and sets `gcTime: 0` (STY-113 D17).
- Platform jobs' invitations have no action. STY-110 D11 also forbids reissuing them.
  For a duplicate or a lost first answer, the recovery points to Re-invite. The Admin
  sends the new link themselves.
- The existing dialog pins its header and footer where the screen has room. Its
  small-screen fallback lets the whole sheet scroll. The URL uses the pinned DHCW
  release's monospace font token. `FormField` can put the invitation error below its
  input while existing fields keep it above.
- API mode alone changes. The API, shared data format, Google access and Sheets
  writes are unchanged.

### Contract for dependents

- STY-113 can reuse `RolePicker` with the member's current role, the roles and
  invitations reads in `use-management-lists.ts` (roles include permissions),
  `membersKeysFor`, `useManagementRefusal` (how a refused roles, invitations or
  write answer forgets the Admin lists and checks the session; a refused members read
  forgets them in `use-member-directory.ts`, and `MembersRepositoryProvider` forgets
  them on any page once the session loses `members:manage` or the tenant) and the
  [write rule](../../EPC-025-tenant-members-and-invitations/delivery-notes.md).
  The page tree stays the same when management appears or goes, so state under
  `MemberList` survives it.
  The invitation list uses the API's order and expiry status. A role badge needs the
  matching role from the separate roles read. A failure of that read leaves the
  invitation and member lists usable.
- Extend the two journeys in `full-stack/members.spec.ts` for member changes and
  revocation. `fixtures/redeem-invitation.ts` takes the link the Admin copied.
  The browser fake serves only reads for these screens.

### Scenario evidence

- **S2, domain and adapter.** The email and link tests first failed on the missing
  helpers. The adapter tests first failed on the missing repository methods. The
  passing cases cover ASCII before case conversion, exact and wildcard domains,
  a fragment round trip under a base path, typed refusals, bodyless reissue,
  lost answers and replay with the original key.
- **S2, directory and panel.** `members-page-invitations.test.tsx` covers roles, providers,
  the existing-member warning, refusals, metadata-only recovery, both reissue paths,
  clipboard fallback and Welsh-first copying. Holding back the first list read exposed
  a missing new row. Cancelling that read before invalidation fixed the regression.
  The full-stack Members spec creates and copies a link, checks the Admin tab for
  leaks, redeems in a second context and checks the read-only directory. It also
  replaces a working link. The shared redemption spec still runs independently.
- **S2 and S5, privacy.** The write hook and page tests went red when the cache
  lifetime, reset, person key, permission purge or write-start guards were removed
  in turn. They cover tenant changes, sign-out, a different person, same-person expiry
  and read or write refusals with an unchanged session after a failed check. A
  demotion while viewing Account left the invitation and role caches populated. The
  regression now passes with permission loss handled across pages.
- **S5, accessibility.** The targeted Members specs check keyboard focus, Welsh
  reflow at 375px and light and dark axe scans, including empty, failed, form,
  confirmation and sharing states. The real reissue journey caught focus returning
  to the old row. Letting the new panel take initial focus after confirmation fixed it.
  Page tests keep Refresh focused as the first Admin read arrives and as access
  changes, and return focus to the row when a confirmed reissue is refused. An
  expired session during a reissue explains itself and gives current instructions
  once reconnected. A create refused as not found closes Invite and checks access.
  The empty-list summary waits for a successful read, an Admin removed from a
  tenant while on another page keeps none of its members data, and an open Invite
  stops matching member emails once the session expires; each went red without its
  fix.
