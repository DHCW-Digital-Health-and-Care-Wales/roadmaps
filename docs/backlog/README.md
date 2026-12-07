# Backlog

The index of live work. Terminal epics, slices, chores and defects are indexed in the
**[Archived backlog](_archive/README.md)**.

New records start from `_templates/`, statuses follow `_templates/status-lifecycle.md`,
and delivery follows `.agents/skills/implement-story/SKILL.md`: one record, one reviewed
PR. `docs/AGENTS.md` has the layout and ID rules. A record in a terminal status moves to
`_archive/`, and its row here moves to the archived backlog's index in the same change.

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

| Epic                                                                                                                                         | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status         |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| [EPC-011 Adding roadmaps and items](EPC-011-adding-roadmaps-and-items/README.md)                                                             | STY-040–STY-051, STY-070, STY-080–STY-082: add a roadmap from the list, written at once and not published, and add an item, pending until published; one dialog adds and edits a roadmap, one an item; reorder and remove items; quick add a title where an item goes; removing a roadmap is for later                                                                                                                                                                                                                                                                  | Active         |
| [EPC-018 Seeing where a moved item went](EPC-018-seeing-where-a-moved-item-went/README.md)                                                   | STY-071–STY-075: mark the item last moved until the next move or the move is undone or published, let it travel to its new place, let "Undo order" travel back, and keep an item's tags together and still; the same motion elsewhere is an idea to grill (design E of the moved item UX analysis)                                                                                                                                                                                                                                                                      | Active         |
| [EPC-019 Edit panels that keep their buttons in view](EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md)                         | STY-076–STY-078, STY-083: pin a dialog's title and buttons while its form scrolls (not on a phone or a short window), trial editing in a right-hand side panel, now the default with a dialog chosen in the account menu, then settle on one                                                                                                                                                                                                                                                                                                                            | Active         |
| [EPC-023 Hosting and infrastructure security](EPC-023-hosting-and-infrastructure-security/README.md)                                         | STY-123, STY-118, STY-124–STY-126 (superseding STY-119), STY-120–STY-122, CHO-069: runtime sign-in provider discovery, production container image & API static serving, `dev` API mode/ingress/tools image, Terraform modules & keyless Cloud Build `dev` pipeline (chosen over GitHub Actions WIF under DHCW org policies), live `dev` bootstrap & SLSA key pinning, custom domain/LB/Cloud Armor/CDN, `pre-prod`/`prod` Cloud Deploy promotion & Google Workspace OIDC, audited platform jobs, retention purges, security alerting & Trusted Types enforcement        | Active         |
| [EPC-024 Tenancy, sign-in and optional API mode](EPC-024-tenancy-sign-in-and-optional-api-mode/README.md)                                    | STY-093, CHO-049, STY-102–STY-109, STY-152: threat model, tenancy/access schema & RLS enforcement, deterministic seeder, platform CLI, route authorisation & CSRF guard, OIDC sign-in (local mock + Google Workspace) & sessions, mock OIDC picker UX, just-in-time app shell UX prototypes, and optional editor API mode (`VITE_DATA_SOURCE=api`) with sign-in, session warning, single-tenant DHCW shell (`/$tenantSlug/…`), Account page and stub roadmap repository beside Sheets (multi-tenant backend and URLs from day one; multi-tenant switcher UX in EPC-030) | Active         |
| [EPC-025 Tenant members and invitations](EPC-025-tenant-members-and-invitations/README.md)                                                   | STY-094, STY-110–STY-114: single-use invitations and member/role management across the API and editor (Tenant Admins inviting Product Leads, copying links, revoking invitations, changing roles and removing members with the last-admin guard; invited users accepting links; read-only directory for non-admins), followed by six-monthly access reviews and asking for access                                                                                                                                                                                       | Active         |
| [EPC-026 Roadmaps, lists and versioned API](EPC-026-roadmaps-lists-and-versioned-api/README.md)                                              | STY-115–STY-116, STY-127–STY-128, STY-130–STY-132, STY-135–STY-137, STY-140–STY-141, STY-143–STY-147, STY-153 & CHO-076 (Done), STY-148, STY-154, CHO-074, CHO-077: tenant families/categories/organisations/tags, roadmaps, items, v2 snapshots, publications, scratches, three-way merge save and atomic save-and-publish for Sheets-mode parity, with co-lead assignments, discard, retire/reinstate, full admin lists, history/restore, redaction and scratch expiry reserved for later stories                                                                     | Active         |
| [EPC-027 Editor roadmap editing on the API](EPC-027-editor-roadmap-editing-on-the-api/README.md)                                             | STY-117, STY-129, STY-133–STY-134, STY-138–STY-139, STY-142 & STY-151 (Done), STY-149–STY-150, STY-155–STY-156: tenant-bound `ApiRoadmapRepository` reads, Admin-only Families page, independent bilingual item details and item viewing, role/assignment-aware read-only detail page, publish/unpublish toggle, scratch-backed editing and conflict review for Sheets-mode parity, with live server scratch/shared-draft UX, co-lead assignments, retired roadmaps and history/restore reserved for later stories                                                      | Active         |
| [EPC-028 Public read API, Sheets migration, Entra and switch-over](EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | Placeholder: unauthenticated public read API and public-site switch, Sheets quarantine import, Microsoft Entra ID & identity linking + Google retirement, penetration test, production cut-over and Sheets adapter removal (same-origin static editor serving moved to EPC-023 `STY-118`)                                                                                                                                                                                                                                                                               | Needs grilling |
| [EPC-029 Public site DHCW design tokens](EPC-029-public-site-dhcw-design-tokens/README.md)                                                   | STY-099: placeholder epic split from EPC-022 to align `apps/public-site` with ADR-010's DHCW design system tokens once design input settles brand-correct values                                                                                                                                                                                                                                                                                                                                                                                                        | Needs grilling |
| [EPC-030 Multi-tenant organisation switching and onboarding UX](EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md)     | Placeholder: multi-tenant editor UX deferred from `STY-108`/`STY-109` while the backend and `/$tenantSlug/…` routes stay multi-tenant from day one — Account menu tenant switcher, multi-tenant `/` landing/picker and joining a second NHS Wales organisation in the UI                                                                                                                                                                                                                                                                                                | Needs grilling |

## Slices

Cross-epic vertical slices in `slices/`, pointing one-way to the stories to select or add
from their epics (epics and stories never reference slices) without duplicating epic or
story detail.

| Slice                                                                              | Spans            | Status |
| ---------------------------------------------------------------------------------- | ---------------- | ------ |
| [Roadmap editing and conflict review on the API](slices/roadmap-editing-on-api.md) | EPC-026, EPC-027 | Active |

## Chores

| ID                                                                                    | Chore                                                                                                                            | Status         |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| [CHO-014](chores/CHO-014-slim-the-e2e-suite.md)                                       | Each check in the test suite is held once, at the lowest layer that can see it: the umbrella of CHO-036 to CHO-042               | Proposed       |
| [CHO-022](chores/CHO-022-the-prototype-stylesheet-draws-todays-shell.md)              | The `ux-prototypes` stylesheet draws a roadmap's page in today's shell: the navigation, the stuck header and the pinned foot bar | Proposed       |
| [CHO-023](chores/CHO-023-prototype-a-layout-in-the-apps-own-code.md)                  | Add an owner-requested in-code layout prototype shape to `ux-prototypes`, with guardrails                                        | Proposed       |
| [CHO-024](chores/CHO-024-the-session-warning-draws-its-x-as-a-dialog-does.md)         | The session warning's corner X is level with its title and drawn once, as a dialog's is                                          | Proposed       |
| [CHO-027](chores/CHO-027-a-settled-thread-keeps-a-shared-checkouts-ports.md)          | Settling a thread stops tearing down the ports and servers of a checkout the next orchestrated item still uses                   | Proposed       |
| [CHO-033](chores/CHO-033-the-markdown-link-check-checks-anchors.md)                   | The Markdown link check checks each link's anchor, not only its file                                                             | Proposed       |
| [CHO-035](chores/CHO-035-test-regexes-match-interpolated-strings-literally.md)        | Test regexes match the strings they interpolate literally                                                                        | Proposed       |
| [CHO-052](chores/CHO-052-upgrade-typescript-to-7-and-remove-dependabot-ignore.md)     | Upgrade TypeScript to 7 and remove the Dependabot major-version ignore                                                           | Proposed       |
| [CHO-069](chores/CHO-069-enforce-trusted-types-after-pre-prod-trial.md)               | Enforce Trusted Types on the editor document once signed-in `dev` and `pre-prod` trials run clean (`STY-118` D9 exit condition)  | Proposed       |
| [CHO-071](chores/CHO-071-move-api-script-polling-and-probing-to-python.md)            | Move `api.sh` readiness polling and host-network probing into Python once the next change adds polling or probing logic          | Proposed       |
| [CHO-072](chores/CHO-072-run-no-app-jobs-for-root-package-tests.md)                   | A pull request that changes only the root package's tests runs no app's jobs                                                     | Proposed       |
| [CHO-073](chores/CHO-073-guard-cloud-build-configs-against-substitutions-in-shell.md) | No Cloud Build config puts a substitution into shell text                                                                        | Needs grilling |
| [CHO-074](chores/CHO-074-drop-interim-roadmaps-published-column.md)                   | Drop the interim `roadmaps.published` column in a release after `STY-140` (`publications`) ships (EPC-026)                       | Placeholder    |
| [CHO-077](chores/CHO-077-collapse-internal-whitespace-on-family-and-list-names.md)    | Collapse runs of internal whitespace on `families` and tenant list names to align with `STY-144` tags (EPC-026)                  | Proposed       |

Live chores sit in `chores/`; list each here as `CHO-<nnn>` with its Status token.

## Defects

| ID                                                                                                         | Defect                                                                                 | Status       |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------ |
| [DEF-035](defects/DEF-035-the-editors-layering-lint-misses-dynamic-imports.md)                             | The editor's layering lint misses `import()` and `import("…")` types                   | Needs triage |
| [DEF-037](defects/DEF-037-the-editors-layering-lint-skips-files-that-are-not-typescript.md)                | The editor's layering lint skips files under `src/` that are not `.ts` or `.tsx`       | Needs triage |
| [DEF-041](defects/DEF-041-the-editors-status-messages-quote-english-it-cannot-mark.md)                     | The editor's status messages quote English it cannot mark                              | Needs triage |
| [DEF-042](defects/DEF-042-the-editors-fields-hold-english-with-no-lang.md)                                 | The editor's fields hold English with no lang                                          | Needs triage |
| [DEF-044](defects/DEF-044-the-api-mode-editor-describes-itself-as-a-google-account-tool.md)                | The API-mode editor describes itself as a tool for a connected Google account          | Proposed     |
| [DEF-045](defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md)                              | Most CHECK constraints carry their prefix twice (EPC-026)                              | Needs triage |
| [DEF-046](defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md) | The API-mode editor names Google and the spreadsheet in its roadmap messages (EPC-027) | Proposed     |
| [DEF-052](defects/DEF-052-the-tcp-user-timeout-test-fails-now-and-then-on-rollback-after-disconnect.md)    | The `tcp_user_timeout` test fails now and then on rollback during cleanup              | Needs triage |
| [DEF-053](defects/DEF-053-a-publication-can-start-before-the-one-it-supersedes.md)                         | A publication can start before the one it supersedes (EPC-026)                         | Needs triage |

A defect found during delivery is recorded in `defects/` with
Status `Needs triage` and listed here until the owner triages it.
