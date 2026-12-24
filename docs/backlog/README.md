# Backlog

The index of live work. Terminal epics, slices, chores and defects are indexed in the
**[Archived backlog](_archive/README.md)**.

New records start from `_templates/`, statuses follow `_templates/status-lifecycle.md`,
and delivery follows `.agents/skills/implement-story-slim/SKILL.md`: one record, one reviewed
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

<!-- Rows stay unpadded, so that a longer cell changes one row: Prettier would pad every
row to it, which conflicts with each branch that changes another. -->

<!-- prettier-ignore-start -->

## Epics

| Epic | Summary | Status |
| --- | --- | --- |
| [EPC-011 Adding roadmaps and items](EPC-011-adding-roadmaps-and-items/README.md) | STY-040–STY-051, STY-070, STY-080–STY-082: add a roadmap from the list, written at once and not published, and add an item, pending until published; one dialog adds and edits a roadmap, one an item; reorder and remove items; quick add a title where an item goes; removing a roadmap is for later | Active |
| [EPC-018 Seeing where a moved item went](EPC-018-seeing-where-a-moved-item-went/README.md) | STY-071–STY-075: mark the item last moved until the next move or the move is undone or published, let it travel to its new place, let "Undo order" travel back, and keep an item's tags together and still; the same motion elsewhere is an idea to grill (design E of the moved item UX analysis) | Active |
| [EPC-019 Edit panels that keep their buttons in view](EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md) | STY-076–STY-078, STY-083: pin a dialog's title and buttons while its form scrolls (not on a phone or a short window), trial editing in a right-hand side panel, then settle on a shared `SidePanel` shell and remove the dialog toggle (`STY-078`, `Proposed`) | Active |
| [EPC-023 Hosting and infrastructure security](EPC-023-hosting-and-infrastructure-security/README.md) | STY-123, STY-118, STY-124–STY-126 (superseding STY-119), STY-162–STY-163, STY-159, STY-240, STY-254–STY-258 and STY-264 (superseding STY-120), STY-260–STY-261, STY-270, STY-265–STY-269, STY-121–STY-122, CHO-069, CHO-115, CHO-145: runtime sign-in provider discovery, production container image & API static serving, `dev` API mode/ingress/tools image, Terraform modules & keyless Cloud Build `dev` pipeline (chosen over GitHub Actions WIF under DHCW org policies), live `dev` bootstrap & SLSA key pinning, bootstrap GCS `policy-check` & IAP guard, public `dev-seed`/ingress tools & scale-to-zero `dev` public-read service, delegated `prod`/`pre-prod` Cloud DNS zones & CAA records, direct private-IP Cloud SQL IAM auth, reusable non-`dev` bootstrap, `pre-prod` foundation & custom domain/LB/Cloud Armor/CDN edge, `pre-prod` platform operator Cloud Run Jobs, Python wrapper, live zero-real-data CLI/CDN `200`/clean-reset proof (`STY-260`, `STY-270`, `STY-261`), `pre-prod` change control, recovery, retention, alerting & first Google sign-in on a temporary test tenant (`STY-265`–`STY-269`), `prod` Cloud Deploy promotion & Google Workspace OIDC, `prod` platform jobs, retention purges, security alerting, Trusted Types enforcement & strict `pre-prod`/`prod` non-service-account IAM allow-listing | Active |
| [EPC-025 Tenant members and invitations](EPC-025-tenant-members-and-invitations/README.md) | STY-094, STY-110–STY-114, STY-171–STY-174, STY-176, STY-178–STY-179: single-use invitations and member/role management across the API and editor (Tenant Admins inviting Product Leads, copying links, revoking invitations, changing roles and removing members with the last-admin guard; invited users accepting links; read-only directory for non-admins), followed by six-monthly access reviews and asking for access | Active |
| [EPC-026 Roadmaps, lists and versioned API](EPC-026-roadmaps-lists-and-versioned-api/README.md) | STY-115–STY-116, STY-127–STY-128, STY-130–STY-132, STY-135–STY-137, STY-140–STY-141, STY-143–STY-148, STY-153–STY-154, STY-166–STY-167, STY-175, STY-177, STY-183–STY-185, STY-220–STY-224, CHO-076 & CHO-077 (Done), STY-242–STY-244, STY-252, STY-272, STY-273, CHO-080, CHO-082, CHO-101, CHO-111 & CHO-134 (`Proposed`), CHO-141 (`Needs grilling`), STY-190, STY-193, STY-194 & CHO-074 (`Placeholder`): tenant families/categories/organisations/tags, roadmaps, items, v2 snapshots, publications, scratches, three-way merge save and atomic save-and-publish for Sheets-mode parity, cross-person scratch deletion (`STY-166`) and roadmap assignments (`STY-177`, `STY-167`), live scratch lifecycle, snapshot reads, save notes and snapshot-pinned publishing, bilingual organisation short names and abbreviations (`STY-272`, after `DEF-065`), tag-history decoupling (`CHO-134`, after `STY-272`), bounded list caps (`CHO-082`), Welsh displayed-name uniqueness (`CHO-141`), tenant tags read (`STY-252`), family usage and paired Welsh family names (`STY-273`), Admin category and organisation create/update/retire/reinstate (`STY-242`–`STY-244`, `STY-243` after `STY-272`), restore/discard/scratch-expiry placeholders (`STY-190`, `STY-193`, `STY-194`), with tag rename, family/tag/roadmap retire/reinstate and redaction reserved for later stories | Active |
| [EPC-027 Editor roadmap editing on the API](EPC-027-editor-roadmap-editing-on-the-api/README.md) | STY-117, STY-129, STY-133–STY-134, STY-138–STY-139, STY-142, STY-151, STY-155, STY-149, STY-150, STY-156, STY-168, STY-169, STY-180–STY-182, STY-196, STY-197, STY-170, STY-225, STY-226, STY-186, STY-198, STY-227, STY-187, STY-228, STY-217, STY-229, STY-188, STY-218, STY-189, STY-219, STY-249, STY-250, STY-251 (Done), `CHO-143`, `STY-248`, `STY-274`, `STY-245`, `STY-246`, `STY-275`, `STY-271`, `STY-247`, `STY-276` & `STY-253` (`Proposed`), STY-191, STY-192 & STY-195 (`Placeholder`): tenant-bound `ApiRoadmapRepository` reads, Admin-only Families page, independent bilingual item details and item viewing, role/assignment-aware read-only detail page, publish/unpublish toggle, scratch-backed editing and conflict review for Sheets-mode parity, assignments, list filter (`STY-196`), Account links (`STY-197`) and leads on cards (`STY-170`), live server scratch (`STY-225`, `STY-226`, `STY-186`), unsynced-only leave warnings and cross-screen alignment (`STY-198`), Save to shared draft and `Publish now…` (`STY-227`, `STY-187`), header cue (`STY-228`), secondary `Save and publish` and `SplitButton` (`STY-217`), filtered snapshot history and links (`STY-229`, `STY-188`), publication selection (`STY-218`), card cues (`STY-189`), navigation (`STY-219`), draft-header banner, framed-paper snapshot and Version history copy tidy-up (`STY-249`–`STY-251`), unified API write lost-answer replay & mutation `networkMode` (`CHO-143`), Families side-panel refactor and Welsh family names (`STY-248`, `STY-274`) plus Admin category and organisation add/change/retired-reference/retire/reinstate (`STY-245`, `STY-246`, `STY-275`, `STY-271`, `STY-247`, `STY-276`) and tenant-wide tag suggestions (`STY-253`), with polling, side-by-side diffs and "Save all" deferred | Active |
| [EPC-028 Public read API, Sheets migration, Entra and switch-over](EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md) | STY-157, STY-160, STY-161, STY-158, STY-164, STY-165 (Done) plus remaining cut-over scope: public-read DB role & restrictive RLS, bulk public read API & split OpenAPI, canonical public-site data model & OGL v3.0 attribution, optional build-time API data source for `apps/public-site` alongside Google Sheets, Sheets quarantine validator & PostgreSQL import CLI (`STY-164`–`STY-165`), Microsoft Entra ID & identity linking + Google retirement, penetration test, production cut-over and Sheets adapter removal (same-origin static editor serving moved to EPC-023 `STY-118`) | Active |
| [EPC-030 Multi-tenant organisation switching and onboarding UX](EPC-030-multi-tenant-organisation-switching-and-onboarding-ux/README.md) | Placeholder: multi-tenant editor UX deferred from `STY-108`/`STY-109` while the backend and `/$tenantSlug/…` routes stay multi-tenant from day one — Account menu tenant switcher, multi-tenant `/` landing/picker and joining a second NHS Wales organisation in the UI | Needs grilling |
| [EPC-031 Design system alignment](EPC-031-design-system-alignment/README.md) | STY-199–STY-216, STY-230–STY-239, STY-241: shared tokens, public CSS Modules and the STY-241 consolidation assessment complete; editor migration paused at STY-206 for design system team review and Q1 grilling | Active |

## Slices

Cross-epic vertical slices in `slices/`, pointing one-way to the stories to select or add
from their epics (epics and stories never reference slices) without duplicating epic or
story detail.

| Slice | Spans | Status |
| --- | --- | --- |
| [Platform operator CLI and live `pre-prod` validation](slices/platform-operator-cli.md) | EPC-024, EPC-023 | Active |
| [`pre-prod` editor with DHCW Google sign-in](slices/pre-prod-editor-with-google-sign-in.md) | EPC-023, EPC-024 | Active |
| [Tenant Admin category and organisation management](slices/tenant-admin-categories-and-organisations.md) | EPC-019, EPC-026, EPC-027 | Active |

Terminal slices are listed in [`_archive/README.md`](_archive/README.md#slices).

## Chores

| ID | Chore | Status |
| --- | --- | --- |
| [CHO-022](chores/CHO-022-the-prototype-stylesheet-draws-todays-shell.md) | The `ux-prototypes` stylesheet draws a roadmap's page in today's shell: the navigation, the stuck header and the pinned foot bar | Proposed |
| [CHO-023](chores/CHO-023-prototype-a-layout-in-the-apps-own-code.md) | Add an owner-requested in-code layout prototype shape to `ux-prototypes`, with guardrails | Proposed |
| [CHO-035](chores/CHO-035-test-regexes-match-interpolated-strings-literally.md) | Test regexes match the strings they interpolate literally | Proposed |
| [CHO-052](chores/CHO-052-upgrade-typescript-to-7-and-remove-dependabot-ignore.md) | Upgrade TypeScript to 7 and remove the Dependabot major-version ignore | Proposed |
| [CHO-069](chores/CHO-069-enforce-trusted-types-after-pre-prod-trial.md) | Enforce Trusted Types on the editor document once signed-in `dev` and `pre-prod` trials run clean (`STY-118` D9 exit condition) | Proposed |
| [CHO-073](chores/CHO-073-guard-cloud-build-configs-against-substitutions-in-shell.md) | No Cloud Build config puts a substitution into shell text | Needs grilling |
| [CHO-074](chores/CHO-074-drop-interim-roadmaps-published-column.md) | Drop the interim `roadmaps.published` column in a release after `STY-140` (`publications`) ships (EPC-026) | Placeholder |
| [CHO-078](chores/CHO-078-retire-the-not-implemented-error-kind.md) | No error kind or notice is kept for an API method not served yet | Needs grilling |
| [CHO-080](chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md) | Refuse `Cc`, non-emoji `Cf` and non-`L`/`N`/`P`/`S` blank names across all four lists via `wire.VISIBLE_TEXT`, allowing RGI emojis (EPC-026) | Proposed |
| [CHO-082](chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) | Cap all four tenant lists (`10,000` tags; `200` per other list, active + retired) under `'lists'` lock after `CHO-134`, with per-list `409`s, editor outcomes & importer warnings (EPC-026) | Proposed |
| [CHO-101](chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md) | Tenant list writes guard against concurrent membership end and role change (EPC-026) | Proposed |
| [CHO-107](chores/CHO-107-switch-editor-from-hash-to-path-routing.md) | The editor uses path routing on Cloud Run once GitHub Pages retires | Needs grilling |
| [CHO-111](chores/CHO-111-remove-unused-republish-if-published-from-save-api.md) | Remove unused `republishIfPublished` and `PublishMode.IF_PUBLISHED` from `POST …/save` in a release after `STY-187` deploys (EPC-026) | Proposed |
| [CHO-112](chores/CHO-112-reconcile-button-group-and-button-join-in-editor.md) | Reconcile `ButtonGroup` and `Button join` edge-joining mechanisms in the editor now that `STY-217` added `ButtonGroup` | Needs grilling |
| [CHO-113](chores/CHO-113-document-docker-image-cooldown-limit-and-add-manual-age-check.md) | Document Dependabot's container-image cooldown limit and add a manual image-age check | Proposed |
| [CHO-114](chores/CHO-114-upgrade-babel-core-to-8-and-remove-dependabot-ignore.md) | Upgrade `@babel/core` to 8 and remove the Dependabot major-version ignore | Proposed |
| [CHO-115](chores/CHO-115-policy-check-allow-lists-all-human-project-iam-bindings.md) | `policy-check` allow-lists all non-service-account project IAM bindings in `pre-prod` and `prod` (EPC-023) | Needs grilling |
| [CHO-117](chores/CHO-117-load-editor-i18n-catalogues-lazily.md) | Load editor English and Welsh `i18next` catalogues lazily per active language | Needs grilling |
| [CHO-118](chores/CHO-118-lazy-load-editor-forms-with-permission-gated-preloading.md) | Lazy-load editor forms with permission-gated preloading and bundle-budget checks (review once prod is live) | Placeholder |
| [CHO-120](chores/CHO-120-split-editor-gate-and-workspace-bundles.md) | Split editor gate and workspace layouts and drop the monolithic vendor chunk | Needs grilling |
| [CHO-134](chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) | Move `tags` out of `'lists'` snapshots (`schema_version = 4` after `STY-272`), skip snapshots on tag-only/empty writes (`entity_type <> 'tag'`), revoke definer `tags` `SELECT`/policy & amend `ADR-015` (v4-only) ahead of `CHO-082` (EPC-026) | Proposed |
| [CHO-136](chores/CHO-136-consolidate-editor-component-interface-refactors-from-cho-119.md) | Consolidate optional editor component interface refactors logged during `CHO-119` (`RoadmapHeaderProps`, `EditFormField<F>`, `EditableItemProps`) | Needs grilling |
| [CHO-141](chores/CHO-141-enforce-welsh-displayed-name-uniqueness-across-tenant-lists.md) | Enforce Welsh displayed-name uniqueness (`coalesce(name_cy, name_en)`) across tenant lists (EPC-026) | Needs grilling |
| [CHO-143](chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) | Unify all idempotent API writes onto one replay-allowlist `settleWrite` helper and set global `mutations: { networkMode: "always" }` in `createQueryClient()` (EPC-027) | Proposed |

Live chores sit in `chores/`; list each here as `CHO-<nnn>` with its Status token.

## Defects

| ID | Defect | Status |
| --- | --- | --- |
| [DEF-056](defects/DEF-056-the-editing-forms-say-a-length-bound-only-once-it-is-passed.md) | The editing forms say a length bound only once it is passed (EPC-027) | Needs grilling |
| [DEF-060](defects/DEF-060-the-full-stack-co-lead-conflict-spec-s-move-menu-stays-open-now-and-then.md) | The full-stack co-lead conflict spec's move menu stays open now and then | Needs grilling |
| [DEF-064](defects/DEF-064-policy-check-would-log-a-malformed-access-token-in-its-crash.md) | policy-check would log a malformed access token in its crash | Needs triage |
| [DEF-065](defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md) | Organisation codes the API admits can fail the public site's sync (immutable `organisations.key`, ahead of `STY-272`) | Proposed |
| [DEF-066](defects/DEF-066-a-roadmap-slugged-privacy-or-accessibility-collides-with-an-info-page.md) | A roadmap slugged privacy or accessibility collides with an info page | Needs triage |
| [DEF-067](defects/DEF-067-unclosed-psycopg-connection-can-fail-an-unrelated-api-test-at-gc.md) | An unclosed psycopg connection can fail an unrelated API test at GC | Needs triage |
| [DEF-069](defects/DEF-069-the-development-mock-returns-500-for-invalid-form-encoding.md) | The development mock returns 500 for invalid form encoding | Needs triage |
| [DEF-073](defects/DEF-073-welsh-publish-disclosure-uses-masculine-demonstrative-for-fersiwn.md) | Welsh publish disclosure uses masculine demonstrative for `fersiwn` (EPC-027) | Needs triage |
| [DEF-074](defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md) | Self-unassignment freshness check drops a re-read that finishes within the same millisecond (EPC-027) | Needs triage |
| [DEF-075](defects/DEF-075-item-and-removal-dialogs-collide-on-sibling-numeric-keys.md) | Item and removal dialogs collide on sibling numeric React keys (EPC-011) | Needs triage |
| [DEF-076](defects/DEF-076-stale-me-session-check-can-resurrect-a-session-ended-by-401.md) | Stale `/me` session check can resurrect a session already ended by a 401 | Needs triage |
| [DEF-078](defects/DEF-078-the-api-scripts-port-test-fails-when-its-mock-stub-starts-slowly.md) | The API script's port test fails when its mock's stub starts slowly |

A defect found during delivery is recorded in `defects/` with
Status `Needs triage` and listed here until the owner triages it.

<!-- prettier-ignore-end -->
