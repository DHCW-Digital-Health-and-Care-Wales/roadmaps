# Backlog

Each record holds its own status, and nothing here repeats it: a shared list of statuses is
one that every PR edits.

- **In a checkout**, `pnpm backlog` lists the live work under its epics with each status,
  `pnpm backlog EPC-<nnn>` everything in one epic, closed records included, and
  `pnpm backlog next` the next free IDs.
- **On GitHub**, an epic's folder lists its live stories by name above its `README.md`, and
  [chores](chores/), [defects](defects/) and [slices](slices/) list theirs. A record opens
  with its status. Signed in, search by status:
  [Proposed](https://github.com/search?type=code&q=repo%3ADHCW-Digital-Health-and-Care-Wales%2Froadmaps%20path%3Adocs%2Fbacklog%20NOT%20path%3A_archive%20NOT%20path%3A_templates%20%22Status%2A%2A%3A%20Proposed%22) (ready to deliver),
  [In progress](https://github.com/search?type=code&q=repo%3ADHCW-Digital-Health-and-Care-Wales%2Froadmaps%20path%3Adocs%2Fbacklog%20NOT%20path%3A_archive%20NOT%20path%3A_templates%20%22Status%2A%2A%3A%20In%20progress%22),
  [Needs grilling](https://github.com/search?type=code&q=repo%3ADHCW-Digital-Health-and-Care-Wales%2Froadmaps%20path%3Adocs%2Fbacklog%20NOT%20path%3A_archive%20NOT%20path%3A_templates%20%22Status%2A%2A%3A%20Needs%20grilling%22),
  [Needs triage](https://github.com/search?type=code&q=repo%3ADHCW-Digital-Health-and-Care-Wales%2Froadmaps%20path%3Adocs%2Fbacklog%20NOT%20path%3A_archive%20NOT%20path%3A_templates%20%22Status%2A%2A%3A%20Needs%20triage%22) or
  [Placeholder](https://github.com/search?type=code&q=repo%3ADHCW-Digital-Health-and-Care-Wales%2Froadmaps%20path%3Adocs%2Fbacklog%20NOT%20path%3A_archive%20NOT%20path%3A_templates%20%22Status%2A%2A%3A%20Placeholder%22).

New records start from `_templates/`, statuses follow `_templates/status-lifecycle.md`,
and delivery follows `.agents/skills/implement-story-slim/SKILL.md`: one record, one reviewed
PR. `docs/AGENTS.md` has the layout and ID rules. A record in a terminal status moves to the
[archived backlog](_archive/README.md).

## Personas

- [Product Lead](personas/product-lead.md): manages the public Now / Next / Later roadmaps
  of the products they lead; the editor's primary user. Accepted (2026-11-10; updated for
  multi-tenant API mode 2026-11-25).
- [Tenant Admin](personas/tenant-admin.md): dual-hatted senior Product Lead or
  delivery/service manager who administers one NHS Wales organisation's members,
  invitations, roles and shared lists, and steps in on any roadmap (`Admin` role,
  ADR-019). Accepted (2026-11-25).
- [Viewer](personas/viewer.md): read-only internal member who reviews unpublished drafts,
  cross-product plans, version history and the member directory (`Viewer` role, ADR-019).
  Accepted (2026-11-25).
- [Public reader](personas/public-reader.md): anyone reading published roadmaps on
  `apps/public-site/` — health boards and Welsh Government stakeholders first, then DHCW
  staff, then patients and the public. Accepted (2026-11-25).

## Epics

- [EPC-011 Adding roadmaps and items](EPC-011-adding-roadmaps-and-items/): add,
  change, reorder and remove roadmaps and items in the editor
- [EPC-018 Seeing where a moved item went](EPC-018-seeing-where-a-moved-item-went/):
  mark a moved item and let it travel to its new place
- [EPC-023 Hosting and infrastructure security](EPC-023-hosting-and-infrastructure-security/):
  the Google Cloud environments, deployment pipeline and protections outside the code
- [EPC-025 Tenant members and invitations](EPC-025-tenant-members-and-invitations/):
  invite people, manage roles and members, and review access
- [EPC-026 Roadmaps, lists and versioned API](EPC-026-roadmaps-lists-and-versioned-api/):
  roadmaps, items, shared lists, drafts, snapshots and publications behind the API
- [EPC-027 Editor roadmap editing on the API](EPC-027-editor-roadmap-editing-on-the-api/):
  the editor's API mode, from reading roadmaps to private edits, saving and version history
- [EPC-028 Public read API, Sheets migration, Entra and switch-over](EPC-028-public-read-api-sheets-migration-entra-and-switch-over/):
  serve the public site from the API and retire Google Sheets
- [EPC-030 Multi-tenant organisation switching and onboarding UX](EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/):
  the editor for people who belong to more than one organisation
- [EPC-031 Design system alignment](EPC-031-design-system-alignment/): shared DHCW
  design tokens, and moving off Tailwind
- [EPC-032 Comparing versions and item history](EPC-032-comparing-versions-and-item-history/):
  see what differs between two saved versions of a roadmap, and who changed an item
- [EPC-033 Automatic editor refresh](EPC-033-automatic-editor-refresh/):
  keep API-mode screens current without interrupting work or extending idle sessions
- [EPC-034 Searching across an organisation](EPC-034-searching-across-an-organisation/):
  find any roadmap, item or person in the editor from one place
