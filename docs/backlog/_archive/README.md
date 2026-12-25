# Archived backlog

The index rows of the records in this folder: epics, slices, chores and defects in a
terminal status, each pointing at its file here. An index row lives beside its record, so
work in the live tree, a Won't do epic included, is indexed in
[the backlog](../README.md).

## Epics

<!-- prettier-ignore -->
| Epic | Summary | Status |
| --- | --- | --- |
| [EPC-001 Bootstrap](EPC-001-bootstrap/README.md) | STY-001–STY-009: tooling, domain, Google auth and Sheets, i18n, app shell, roadmaps, E2E, CI/CD, final verification | Done |
| [EPC-002 Roadmap list from the roadmap index](EPC-002-roadmap-list-from-roadmaps-tab/README.md) | STY-010–STY-012: list the roadmaps the public site lists, with their information, grouped by family | Done |
| [EPC-003 DHCW design alignment](EPC-003-dhcw-design-alignment/README.md) | STY-013–STY-018: DHCW tokens, type and focus; lint-enforced tokens; DHCW components, shell and logo; on-screen failures and a session warning; look checks without screenshots | Done |
| [EPC-004 Roadmap items](EPC-004-roadmap-items/README.md) | STY-019–STY-021: model a roadmap item from every column, read a roadmap's items by header, and show them on its page under the six placements | Done |
| [EPC-005 Editing](EPC-005-editing/README.md) | STY-022–STY-026: item identity, a write that refuses on a co-lead's conflict, an "About this roadmap" block, editing in place with one publish per roadmap, and conflict review | Done |
| [EPC-006 Product families and colours](EPC-006-product-families-and-colours/README.md) | STY-027–STY-030: families and categories defined once in their own tabs, chosen per roadmap, managed in one page, out-of-step rows fixed | Done |
| [EPC-007 Item placement and organisations](EPC-007-item-placement-and-organisations/README.md) | STY-031–STY-034: move an item between horizons and sections; organisations served by the repository, listed, and chosen per item | Done |
| [EPC-008 Publishing and freshness](EPC-008-publishing-and-freshness/README.md) | STY-035–STY-036: publish or unpublish a roadmap from its page, refused when the public sync would fail; set its Last updated date | Done |
| [EPC-009 Item tags](EPC-009-item-tags/README.md) | STY-037–STY-038: add, rename and remove an item's tags in its edit form, offered the tags the roadmap's other items carry (editor B chosen from four prototypes); Tags and Organisations open on request in the form | Done |
| [EPC-010 Item details](EPC-010-item-details/README.md) | STY-039: write, nest, reorder and remove an item's details, the nested list the public site shows under “What this covers”, in its edit form (editor A, an outline, chosen from three prototypes) | Done |
| [EPC-012 App shell and navigation](EPC-012-app-shell-and-navigation/README.md) | STY-052–STY-057: keep a roadmap's controls and pending changes in view, jump between its placements, move between roadmaps from the shell, see unpublished changes app-wide, a quieter header, and reconnect from the action that needs it | Done |
| [EPC-013 Tidy page tops](EPC-013-tidy-page-tops/README.md) | STY-058–STY-060: one stack on one left edge at the top of the roadmap list and a roadmap's page, one row of controls at the top and once scrolled, no back links (design G of the page headers UX analysis) | Done |
| [EPC-014 A navigation that scales](EPC-014-a-navigation-that-scales/README.md) | STY-061–STY-064: search the navigation, close families one at a time or all together, show only the roadmaps with unpublished changes, and drag its width (the navigation UX analysis's prototype) | Done |
| [EPC-015 A quieter top to a roadmap's page](EPC-015-a-quieter-roadmap-page-top/README.md) | STY-065: the top of a roadmap's page in three rows (actions on the title's row, one line of facts ending in "Product details", the jump control), one Not published notice, a dismissible Beta banner | Done |
| [EPC-016 A roadmap's items at a glance](EPC-016-a-roadmaps-items-at-a-glance/README.md) | STY-066–STY-067, STY-069: a card cuts a field that runs past three lines, with "Show more"; a compact view shows items as rows, chosen by a switch beside Add an item and kept on the device (designs A, D, G of the compact view UX analysis) | Done |
| [EPC-017 Closing a dialog from its top](EPC-017-closing-a-dialog-from-its-top/README.md) | STY-068: a close button (X) at the top right of a dialog, in view as it opens on a phone, closing as Cancel does | Done |
| [EPC-019 Edit panels that keep their buttons in view](EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md) | STY-076–STY-078, STY-083: pin a dialog's title and buttons while its form scrolls (not on a phone or a short window), trial editing in a right-hand side panel, then settle on one shared `SidePanel` shell and remove the dialog toggle | Done |
| [EPC-020 Icons before Tags and Organisations](EPC-020-icons-before-tags-and-organisations/README.md) | STY-079: a tag icon before "Tags" and a building-complex icon before "Organisations" on cards, compact rows, the item forms, the conflict review, "What changes" and the Families page; decorative only | Done |
| [EPC-021 A "Jump to" menu that lines up](EPC-021-a-jump-to-menu-that-lines-up/README.md) | STY-084: in the "Jump to" menu, every row keeps the dot's place and the unplaced warning takes the tick's, so names, counts and dots line up whatever is edited; the links from 768px stay as they are | Done |
| [EPC-022 Monorepo and backend foundation](EPC-022-monorepo-and-backend-foundation/README.md) | STY-085–STY-092, STY-095–STY-098, STY-100–STY-101, CHO-044, CHO-047, CHO-051, CHO-053: a monorepo renamed `roadmaps` (`apps/editor`, `apps/public-site`, `apps/api`), the public site aligned with the editor's code conventions, and the FastAPI + PostgreSQL 18 skeleton, migrations harness, OpenAPI contract and tracing; remaining schema, identity, editor API and public-site token work moved to EPC-024–EPC-029 | Done |
| [EPC-024 Tenancy, sign-in and optional API mode](EPC-024-tenancy-sign-in-and-optional-api-mode/README.md) | STY-093, CHO-049, STY-102–STY-109, STY-152, STY-259, STY-262–STY-263: threat model, tenancy/access schema & RLS enforcement, deterministic seeder, platform CLI (`STY-104`, `STY-259`, `STY-262`–`STY-263`), route authorisation & CSRF guard, OIDC sign-in (local mock + Google Workspace) & sessions, mock OIDC picker UX, just-in-time app shell UX prototypes, and optional editor API mode (`VITE_DATA_SOURCE=api`) with sign-in, session warning, single-tenant DHCW shell (`/$tenantSlug/…`), Account page and stub roadmap repository beside Sheets (multi-tenant backend and URLs from day one; multi-tenant switcher UX in EPC-030) | Done |
| [EPC-029 Public site DHCW design tokens](EPC-029-public-site-dhcw-design-tokens/README.md) | STY-099: shared public tokens and the cross-app exception register | Done |

## Slices

<!-- prettier-ignore -->
| Slice | Spans | Status |
| --- | --- | --- |
| [Seeded roadmaps list on the API](slices/seeded-roadmaps-list-on-api.md) | EPC-026, EPC-027 | Done |
| [Add a roadmap on the API](slices/add-a-roadmap-on-api.md) | EPC-026, EPC-027 | Done |
| [Families and organisations on the API](slices/families-and-organisations-on-api.md) | EPC-026, EPC-027 | Done |
| [Roadmap items on the API](slices/roadmap-items-on-api.md) | EPC-026, EPC-027 | Done |
| [Publications on the API](slices/publications-on-api.md) | EPC-026, EPC-027 | Done |
| [Roadmap editing and conflict review on the API](slices/roadmap-editing-on-api.md) | EPC-026, EPC-027 | Done |
| [Public site on the API and `dev` public hosting](slices/public-site-on-api-and-dev-hosting.md) | EPC-028, EPC-023 | Done |
| [Tenant user management: invitations, members and Product Lead assignments](slices/tenant-user-management.md) | EPC-025, EPC-026, EPC-027 | Done |
| [Roadmap drafting and publishing: private scratch, shared draft and snapshots](slices/roadmap-drafting-and-publishing.md) | EPC-026, EPC-027 | Done |
| [Tenant Admin category and organisation management](slices/tenant-admin-categories-and-organisations.md) | EPC-019, EPC-026, EPC-027 | Done |

## Chores

<!-- prettier-ignore -->
| ID | Chore | Status |
| --- | --- | --- |
| [CHO-001](chores/CHO-001-carry-linked-name-with-pending-choice.md) | Carry the linked name with each pending family/category choice, so renames before first publish are not conflicts | Won't do |
| [CHO-002](chores/CHO-002-show-a-deleted-pending-choice-as-not-listed.md) | Show a pending family or category deleted from its list as not listed | Won't do |
| [CHO-004](chores/CHO-004-share-the-write-failure-copy.md) | Share the eight-key write-failure copy between publishing, families, "Make it match" and adding a roadmap | Done |
| [CHO-005](chores/CHO-005-send-last-updated-to-the-api-in-utc.md) | Send a roadmap's Last updated to the future database API in UTC, once it replaces Sheets | Won't do |
| [CHO-007](chores/CHO-007-rebase-an-open-date-form-after-marking-updated.md) | An open About form takes a date its own "Mark as updated today" wrote as its own | Won't do |
| [CHO-008](chores/CHO-008-settle-the-test-first-rule.md) | Deliveries follow a test-first rule they can keep | Done |
| [CHO-009](chores/CHO-009-prototype-styles-match-the-app.md) | The `ux-prototypes` stylesheet still draws shadcn's greys, not the app's DHCW look | Done |
| [CHO-010](chores/CHO-010-check-adding-a-roadmap-against-a-real-spreadsheet.md) | Check STY-040's write (a copied `Template`, frozen, hidden or protected) against a real test spreadsheet | Done |
| [CHO-011](chores/CHO-011-the-dialog-tests-share-their-setup.md) | The dialog tests share one way to open a dialog, one focus tour and one set of fixtures, before more dialogs copy them | Done |
| [CHO-012](chores/CHO-012-the-other-tests-use-the-shared-fixtures.md) | The other tests take their families, categories and connected state from the shared fixtures | Done |
| [CHO-013](chores/CHO-013-the-page-focus-tour-tells-its-stops-apart.md) | The page focus tour tells its stops apart, so it can't miss a text field | Done |
| [CHO-014](chores/CHO-014-slim-the-e2e-suite.md) | Each check in the test suite is held once, at the lowest layer that can see it: the umbrella of CHO-036 to CHO-042 and follow-ups CHO-085, CHO-086 and CHO-090 to CHO-093 | Done |
| [CHO-015](chores/CHO-015-check-adding-an-item-against-a-real-spreadsheet.md) | Check STY-045's write (a new item's row appended to a roadmap's tab) against a real test spreadsheet | Done |
| [CHO-016](chores/CHO-016-the-quality-reviewer-reads-the-whole-diff.md) | The quality reviewer reads the whole diff in one pass | Done |
| [CHO-017](chores/CHO-017-the-glossary-says-how-the-editor-shows-a-horizon.md) | The glossary calls a horizon a column, which the editor does not draw and the entry itself says to avoid | Done |
| [CHO-018](chores/CHO-018-the-publish-hook-test-holds-under-load.md) | The publish hook's "read back" test holds when CI is slow | Done |
| [CHO-019](chores/CHO-019-check-a-published-move-against-a-real-spreadsheet.md) | Check STY-051's write (a moved item's row moved, with its cell write, in one request) against a real test spreadsheet | Done |
| [CHO-020](chores/CHO-020-check-a-published-order-against-a-real-spreadsheet.md) | Check STY-050's write (a placement's rows reordered, and a new item's row inserted, in one request) against a real test spreadsheet | Done |
| [CHO-021](chores/CHO-021-the-prototype-check-gives-reviewers-frames-and-text.md) | The prototype page check writes a screenshot per artboard and a text extract, and step 8 hands both to reviewers | Done |
| [CHO-024](chores/CHO-024-the-session-warning-draws-its-x-as-a-dialog-does.md) | The session warning's corner X is level with its title and drawn once, as a dialog's is | Done |
| [CHO-025](chores/CHO-025-check-a-published-removal-against-a-real-spreadsheet.md) | Check STY-070's write (a removed item's row deleted, or the last one cleared, in one request) against a real test spreadsheet | Done |
| [CHO-026](chores/CHO-026-a-dialogs-scrolling-header-can-be-scrolled-by-keyboard.md) | A dialog's header that scrolls by itself at the pinned sizes can be scrolled from the keyboard, and axe holds it | Done |
| [CHO-027](chores/CHO-027-a-settled-thread-keeps-a-shared-checkouts-ports.md) | Settling a thread stops tearing down the ports and servers of a checkout the next orchestrated item still uses | Done |
| [CHO-028](chores/CHO-028-round-one-starts-alongside-the-full-gate.md) | Clarify in `delegation.md`, `validation.md` and `implement-story` that review round 1 waits for the head's full gate | Done |
| [CHO-029](chores/CHO-029-ci-e2e-gets-chromiums-packages-without-a-slow-mirror.md) | CI's E2E job gets Chromium's system packages without waiting on a slow apt mirror | Done |
| [CHO-030](chores/CHO-030-e2e-flakes-are-found-by-a-stress-run-not-by-ci.md) | E2E flakes of one kind (a check before the UI settles, a failure only under load) are found by an audit and a stress run | Done |
| [CHO-031](chores/CHO-031-supply-chain-checks-on-every-pull-request.md) | Supply-chain checks on every pull request (dependency review, an OSV audit, CodeQL, release cooldowns) and secrets refused at push | Done |
| [CHO-032](chores/CHO-032-a-security-review-for-a-pr-that-records-a-security-decision.md) | A security-relevant PR gets a security review lane (`threat-review`, Fable 5.2) beside correctness and quality | Done |
| [CHO-033](chores/CHO-033-the-markdown-link-check-checks-anchors.md) | The Markdown link check checks each link's anchor, not only its file | Done |
| [CHO-034](chores/CHO-034-every-package-takes-minimatch-11.md) | Every package takes minimatch 11, so the dependency audit finds nothing to ignore | Done |
| [CHO-036](chores/CHO-036-the-look-checks-tour-and-scan-each-state-once.md) | The look checks tour and scan each state once (part of CHO-014) | Done |
| [CHO-037](chores/CHO-037-the-item-editing-specs-hold-what-their-page-tests-cannot.md) | The item-editing specs hold only what their page tests cannot (part of CHO-014) | Done |
| [CHO-038](chores/CHO-038-the-roadmap-page-specs-repeat-a-run-only-where-it-can-fail-alone.md) | The roadmap page's specs repeat a run only where it can fail alone (part of CHO-014) | Done |
| [CHO-039](chores/CHO-039-the-shell-list-and-navigation-specs-hold-what-their-page-tests-cannot.md) | The shell, list and navigation specs hold only what their page tests cannot (part of CHO-014) | Done |
| [CHO-040](chores/CHO-040-the-connecting-and-publishing-specs-hold-what-their-component-tests-cannot.md) | The connecting and publishing specs hold only what their component tests cannot (part of CHO-014) | Done |
| [CHO-041](chores/CHO-041-the-vitest-suite-asserts-each-rule-once-at-its-lowest-seam.md) | The Vitest suite asserts each rule once, at its lowest seam (part of CHO-014) | Done |
| [CHO-042](chores/CHO-042-every-sideways-scroll-check-uses-one-helper.md) | Every sideways-scroll check uses one helper (part of CHO-014) | Done |
| [CHO-043](chores/CHO-043-the-public-sites-tests-hold-each-check-once.md) | The public site's tests hold each check once, where it can fail alone | Done |
| [CHO-044](chores/CHO-044-one-dev-ports-resolver-for-both-apps.md) | One dev-ports resolver serves both apps (EPC-022's alignment sequence, after STY-095) | Done |
| [CHO-045](chores/CHO-045-the-lint-disables-sty-095-added-are-fixed-at-their-cause.md) | The lint disables STY-095 added are fixed at their cause | Done |
| [CHO-046](chores/CHO-046-one-plugin-owns-each-react-rule.md) | One plugin owns each React rule that react-hooks and `@eslint-react` both run | Done |
| [CHO-047](chores/CHO-047-a-422-never-names-a-key-the-caller-chose.md) | A 422 never names a key the caller chose (EPC-022, from STY-090's security review) | Done |
| [CHO-048](chores/CHO-048-criteria-and-reviews-weigh-code-about-code.md) | The story template and two review skills weigh code about code (from STY-101's grilling) | Done |
| [CHO-049](chores/CHO-049-every-routes-database-wait-has-a-deadline.md) | Every route's wait on the database has a deadline (EPC-024, moved from EPC-022) | Done |
| [CHO-050](chores/CHO-050-the-guide-check-reads-skills-and-agent-definitions.md) | The guide check reads skills and agent definitions (from STY-101's retrospective) | Done |
| [CHO-051](chores/CHO-051-a-422-keeps-the-fields-under-a-wrapped-union-choice.md) | A 422 keeps the fields under a wrapped union choice (EPC-022, from CHO-047) | Won't do |
| [CHO-053](chores/CHO-053-a-422-trims-only-the-forbidden-key-without-walking-internals.md) | A 422 trims only the forbidden key without walking FastAPI or Pydantic internals (EPC-022) | Done |
| [CHO-054](chores/CHO-054-align-api-guide-422-rule-with-adr-020.md) | Align `apps/api/AGENTS.md`'s refusal rule with ADR-020's 422 `loc` rule (after CHO-053 and DEF-040) | Done |
| [CHO-055](chores/CHO-055-database-tests-set-up-incidental-rows-with-the-seed-factories.md) | Database tests set up incidental rows with the seed factories (from STY-105's retrospective) | Done |
| [CHO-056](chores/CHO-056-the-database-test-guide-points-at-the-seeding-helpers.md) | The database test guide points at the seeding helpers (from CHO-055's retrospective) | Done |
| [CHO-058](chores/CHO-058-database-tests-read-state-through-typed-helpers.md) | Database tests read state through typed helpers (from CHO-055's retrospective) | Done |
| [CHO-059](chores/CHO-059-the-schema-suite-opens-change-sets-through-a-harness-helper.md) | The schema suite opens change sets through a harness helper (from CHO-055's retrospective) | Done |
| [CHO-060](chores/CHO-060-a-check-holds-database-test-setup-to-the-seeding-helpers.md) | A check holds database test setup to the seeding helpers (from CHO-055's retrospective) | Won't do |
| [CHO-061](chores/CHO-061-ci-runs-the-api-mode-editor-against-the-real-api.md) | CI runs the API-mode editor against the real API (the full-stack E2E suite) | Done |
| [CHO-062](chores/CHO-062-skills-and-claude-configuration-skip-the-apps-ci-jobs.md) | The skills and the Claude configuration skip the apps' CI jobs | Done |
| [CHO-063](chores/CHO-063-align-me-membership-name-to-localised-text-object.md) | Align `/api/v1/me` membership name from flat `nameEn`/`nameCy` to `ADR-017`'s `{ en, cy }` wire shape | Done |
| [CHO-064](chores/CHO-064-migration-routines-live-in-checked-sql-files.md) | Migration routines live in paired `.sql` files that plpgsql_check checks | Done |
| [CHO-066](chores/CHO-066-routes-map-responses-with-explicit-typed-constructors.md) | Routes build response models with explicit typed constructors and a shared `LocalisedText` | Done |
| [CHO-067](chores/CHO-067-omit-secure-cookie-attributes-on-local-http-loopback.md) | Omit `Secure` and `__Host-` from auth cookies only on local HTTP loopback so Safari works in local dev | Done |
| [CHO-068](chores/CHO-068-a-public-runbook-records-the-google-cloud-hosting-setup.md) | A public runbook records the Google Cloud hosting setup, with its identifiers kept private | Done |
| [CHO-070](chores/CHO-070-run-full-stack-e2e-against-the-production-image.md) | Consolidate CI full-stack E2E onto the production image in `test` mode with CSP/Trusted Types checks and split Trivy gating | Done |
| [CHO-071](chores/CHO-071-move-api-script-polling-and-probing-to-python.md) | `api.sh`'s readiness waits and port check run in Python (`tools.readiness`), its tests logging-only (with CHO-097) | Done |
| [CHO-072](chores/CHO-072-run-no-app-jobs-for-root-package-tests.md) | A pull request that changes only the root package's tests runs no app's jobs | Done |
| [CHO-075](chores/CHO-075-policy-check-retries-transient-google-api-errors.md) | `policy-check` retries transient Google API errors before failing closed | Done |
| [CHO-076](chores/CHO-076-bound-remaining-text-columns-in-postgresql.md) | Bound all 35 pre-existing non-list `text` columns in PostgreSQL and clear `STY-130`'s legacy allow-list (EPC-026) | Done |
| [CHO-077](chores/CHO-077-collapse-internal-whitespace-on-family-and-list-names.md) | Collapse runs of internal whitespace on `families` and tenant list names to align with `STY-144` tags (EPC-026) | Done |
| [CHO-079](chores/CHO-079-strip-faithful-fake-api-and-align-testing-rules.md) | Strip the faithful API fake and align repository and E2E testing rules with the real API | Done |
| [CHO-080](chores/CHO-080-tenant-list-names-hold-no-invisible-characters.md) | Refuse `Cc`, non-emoji `Cf` and non-`L`/`N`/`P`/`S` blank names across all four lists via `wire.VISIBLE_TEXT`, allowing RGI emojis (EPC-026) | Done |
| [CHO-081](chores/CHO-081-non-product-skill-and-local-script-tests-earn-their-keep.md) | Non-product skill and local-script tests earn their keep | Done |
| [CHO-082](chores/CHO-082-a-tenants-lists-hold-a-bounded-number-of-entries.md) | Cap what the API adds to each tenant list (`10,000` tags; `200` families, categories or organisations, retired ones counted), with typed refusals in the editor and importer warnings (EPC-026) | Done |
| [CHO-083](chores/CHO-083-api-seeder-helper-self-tests-and-unit-suites-drop-bloat-and-cartesian-repeats.md) | API seeder, script fake, helper self-tests and unit suites drop bloat and Cartesian repeats | Done |
| [CHO-084](chores/CHO-084-api-database-integration-suites-drop-raw-sql-checks-column-copies-and-grant-loops.md) | API database integration suites drop raw-SQL CHECKs, static column copies and redundant grant loops | Done |
| [CHO-085](chores/CHO-085-editor-e2e-chrome-dialog-and-geometry-specs-drop-duplication.md) | Editor E2E chrome, dialog/panel and geometry specs hold only browser-only behaviour (CHO-014) | Done |
| [CHO-086](chores/CHO-086-editor-api-adapter-component-and-app-vitest-suites-drop-duplication.md) | Editor API-adapter, component, domain and app Vitest suites drop duplication and class-string tests (CHO-014) | Done |
| [CHO-087](chores/CHO-087-public-site-tests-drop-duplicate-snapshots-jsdom-axe-and-render-overlaps.md) | Public-site tests drop duplicate snapshots, jsdom axe subsets and minor render overlaps | Done |
| [CHO-088](chores/CHO-088-build-and-editor-lint-tests-assert-invariants-without-config-copies-or-duplicate-eslint-boots.md) | Build and editor lint tests assert invariants without config copies or duplicate ESLint boots | Done |
| [CHO-089](chores/CHO-089-api-http-integration-suites-hold-pydantic-edit-rights-and-authz-at-their-lowest-seams.md) | API HTTP integration suites hold Pydantic, edit-rights and authorisation rules at their lowest seams | Done |
| [CHO-090](chores/CHO-090-editor-e2e-editing-navigation-fake-api-and-full-stack-drop-duplicates-and-dead-code.md) | Editor E2E editing, navigation, list, FakeApi and full-stack specs drop Vitest duplicates and dead code (CHO-014) | Done |
| [CHO-091](chores/CHO-091-editor-e2e-look-accessibility-focus-indicator-and-repeat-loops-run-only-where-needed.md) | Editor E2E look, accessibility, focus-indicator and repeat loops run each state only where it can fail alone (CHO-014) | Done |
| [CHO-092](chores/CHO-092-editor-roadmap-detail-page-suites-move-unit-logic-down-and-share-helpers.md) | Editor roadmap-detail page suites move hook/component logic down, remove cross-seam duplicates and share setup helpers (CHO-014) | Done |
| [CHO-093](chores/CHO-093-editor-list-family-auth-hook-and-test-helper-suites-drop-duplicates-and-fake-self-tests.md) | Editor list, family, auth, hook and test-helper suites drop cross-seam duplicates and fake self-tests (CHO-014) | Done |
| [CHO-094](chores/CHO-094-request-models-validate-a-bounded-number-of-unknown-keys.md) | Request models validate at most 26 unknown keys per object, closing an amplification open on sign-in without a session | Done |
| [CHO-095](chores/CHO-095-infrastructure-tests-hold-deploy-and-security-invariants-without-failure-matrix-fakes-or-config-copies.md) | Infrastructure tests hold deploy and security invariants without failure-matrix fakes or config copies | Done |
| [CHO-096](chores/CHO-096-skill-scripts-drop-interfaces-only-their-deleted-tests-used.md) | Skill scripts drop unused interfaces; root design-tokens and skill scripts pass complexity/nesting limits (`Parent: CHO-119`) | Done |
| [CHO-097](chores/CHO-097-the-image-commands-run-without-dockers-host-networking.md) | The image commands run without Docker's host networking | Done |
| [CHO-098](chores/CHO-098-the-api-guide-files-public-read-routes-and-generated-contracts.md) | The API guide files public-read routes and the public contract's generated files | Done |
| [CHO-099](chores/CHO-099-reap-stops-idle-databases-and-reclaims-idle-slots.md) | Reap stops idle worktree databases after 6h (keeping volumes and slots) and reclaims 3d+ idle slots without deleting worktrees, with fast slot re-allocation on resume | Done |
| [CHO-100](chores/CHO-100-assembled-ux-prototype-pages-stay-compact.md) | Assembled `ux-prototypes` frames pages deduplicate repeated SVGs and data-URI images and stay compact under Prettier | Done |
| [CHO-101](chores/CHO-101-guard-lists-writes-against-concurrent-access-changes.md) | Tenant list writes guard against concurrent membership end and role change (EPC-026) | Done |
| [CHO-102](chores/CHO-102-reduce-agent-reading-context-overhead.md) | Agents load binding rules and settled designs without reading full ADR and analysis histories | Done |
| [CHO-103](chores/CHO-103-screenshot-capture-specs-run-through-one-helper.md) | Screenshot capture specs run through one helper | Done |
| [CHO-104](chores/CHO-104-a-pull-request-that-changes-only-agent-scripts-runs-no-apps-jobs.md) | A pull request that changes only agent scripts runs no app's jobs | Done |
| [CHO-105](chores/CHO-105-public-site-vite-config-loads-natively-without-warnings.md) | The public site's Vite config loads natively without warnings | Done |
| [CHO-106](chores/CHO-106-screenshot-capture-helper-usability-and-summary.md) | Screenshot capture helper documents idioms, accepts non-backlog IDs and summarises captures | Done |
| [CHO-108](chores/CHO-108-editor-ui-primitives-own-their-styling-without-call-site-restyling.md) | Editor UI primitives own their styling without call-site restyling (`shadcn/no-restyle`) | Done |
| [CHO-109](chores/CHO-109-editor-compiles-with-react-compiler-and-coverage-guards.md) | The editor compiles every component and hook with React Compiler | Done |
| [CHO-110](chores/CHO-110-reconcile-editor-ui-primitive-visual-divergences.md) | Reconcile visual divergences exposed across editor UI primitives | Done |
| [CHO-116](chores/CHO-116-decompose-scratch-sync-controller-and-tests.md) | Decompose the scratch-sync state machine (`scratch-sync-controller.ts`) and its test suite without changing behaviour (EPC-027) | Done |
| [CHO-119](chores/CHO-119-enforce-cognitive-complexity-and-nesting-limits-across-typescript.md) | Umbrella: enforce cognitive complexity and nesting limits across non-Sheets TypeScript and deepen hotspots (`CHO-121`, `CHO-096`, `CHO-122`–`CHO-133`) | Done |
| [CHO-121](chores/CHO-121-wire-eslint-complexity-ratchet-and-exception-guard.md) | Wire shared ESLint cognitive-complexity and nesting rules with native bulk suppressions and exception guard (`Parent: CHO-119`) | Done |
| [CHO-122](chores/CHO-122-clean-scratch-sync-tail-and-deepen-scratch-sync-hook.md) | Clean remaining scratch-sync complexity hits and deepen `useRoadmapScratchSync` (`Parent: CHO-119`) | Done |
| [CHO-123](chores/CHO-123-decompose-pending-changes-and-its-test-suite.md) | Decompose `pending-changes.ts` behind its facade and split its test suite along the new seams (`Parent: CHO-119`) | Done |
| [CHO-124](chores/CHO-124-decompose-roadmap-publishing-and-save-orchestration.md) | Decompose `RoadmapPublishing` and save orchestration behind unchanged component and hook seams (`Parent: CHO-119`) | Done |
| [CHO-125](chores/CHO-125-consolidate-api-publication-review-hook-state.md) | Consolidate API publication review hook state transitions behind unchanged hook seams (`Parent: CHO-119`) | Done |
| [CHO-126](chores/CHO-126-deepen-roadmap-detail-page-and-header.md) | Deepen `RoadmapDetailPage` and `RoadmapHeader` via cohesive React Compiler-safe hooks and sections (`Parent: CHO-119`) | Done |
| [CHO-127](chores/CHO-127-deepen-snapshot-viewing-and-history-panel.md) | Deepen `RoadmapSnapshotPage`, `SnapshotHistoryPanel` and history panel positioning (`Parent: CHO-119`) | Done |
| [CHO-128](chores/CHO-128-refactor-item-editing-and-form-field-modules.md) | Refactor item editing and form field modules (`details-field`, `tags-field`, `edit-form`, `editable-item`, `use-item-dialog`) (`Parent: CHO-119`) | Done |
| [CHO-129](chores/CHO-129-refactor-members-and-assignments-modules.md) | Refactor editor members and roadmap assignments modules within complexity limits (`Parent: CHO-119`) | Done |
| [CHO-130](chores/CHO-130-refactor-api-http-and-auth-clients.md) | Refactor `api-http-client.ts` and `api-auth-client.ts` within complexity limits (`Parent: CHO-119`) | Done |
| [CHO-131](chores/CHO-131-decompose-api-roadmap-repository-and-msw-tests.md) | Decompose `ApiRoadmapRepository` behind its facade, split its MSW test suite, and tidy `publish-snapshot.ts` (`Parent: CHO-119`) | Done |
| [CHO-132](chores/CHO-132-refactor-api-scratch-repository-and-hydration.md) | Refactor `ApiRoadmapScratchRepository` and scratch hydration behind unchanged repository seams (`Parent: CHO-119`) | Done |
| [CHO-133](chores/CHO-133-decompose-fake-api-clean-test-helpers-and-close-cho-119.md) | Decompose `FakeApi`, clean remaining test helpers, delete editor bulk suppressions and close `CHO-119` (`Parent: CHO-119`) | Done |
| [CHO-134](chores/CHO-134-keep-tag-history-in-change-summaries-not-lists-snapshots.md) | Keep tag history in change summaries: `'lists'` snapshots (`schema_version = 4`) hold no `tags`, and tag-only or empty writes store none (EPC-026) | Done |
| [CHO-135](chores/CHO-135-enforce-duplicate-code-ratchet-in-eslint-and-ci.md) | Enforce a duplicate-code ratchet across ESLint (`sonarjs`) and CI (`jscpd` production clone baseline) | Done |
| [CHO-137](chores/CHO-137-remove-cho-119-refactoring-bloat-in-roadmaps-editing.md) | Remove `CHO-119` refactoring bloat (return bags, shallow splits, flat reducer sync) and non-discriminating tests in `apps/editor/src/features/roadmaps/editing/` (`CHO-122`–`CHO-125`, `CHO-128`) | Done |
| [CHO-138](chores/CHO-138-remove-cho-119-refactoring-bloat-in-roadmap-pages-and-members.md) | Remove `CHO-119` refactoring bloat (return-bag hooks, `cog 0` shells, prop-drilling chains, 5-file write split) in roadmap pages, history panel and members (`CHO-126`, `CHO-127`, `CHO-129`) | Done |
| [CHO-139](chores/CHO-139-remove-cho-119-refactoring-bloat-in-roadmaps-api-infrastructure.md) | Remove `CHO-119` refactoring bloat (single-caller sub-stores, stateless resource factories, facade/hydration return bags) in `apps/editor/src/infrastructure/roadmaps-api/` (`CHO-130`–`CHO-132`) | Done |
| [CHO-140](chores/CHO-140-remove-cho-119-refactoring-bloat-in-test-fixtures-and-workspace-scripts.md) | Remove `CHO-119` refactoring bloat (`FakeApi` callback bags/sprawl, test helper bags/duplication, extra IPC round-trip and script wrappers) in test fixtures and workspace scripts (`CHO-096`, `CHO-133`) | Done |
| [CHO-142](chores/CHO-142-expand-editor-seeded-data-and-refactor-seeder.md) | Expand editor seeded test data across three tenants (`dhcw`, `cwm-aur`, `glan-mor`) with rich families, roadmaps, items, snapshots, scratches and multi-tenant users, and refactor the seeder | Done |
| [CHO-143](chores/CHO-143-unify-api-write-lost-answer-replay-and-mutation-network-mode.md) | Every idempotent API write settles through one replay-allowlist `settleWrite`, and every mutation runs offline at once (EPC-027) | Done |
| [CHO-144](chores/CHO-144-resolve-operator-cli-review-escapes-and-maintainability-findings.md) | Resolve Operator CLI review escapes and maintainability findings (`google_service_account.dormant`, `database.py`/`settings.py` cleanups, hosted `remove-identity --provider local_mock`, real redemption race test, `ADR-015`/`017`/`018` drift) | Done |
| [CHO-145](chores/CHO-145-request-logs-leave-default-only-once-their-bucket-takes-them.md) | Request logs leave `_Default` only once their own bucket takes them (EPC-023) | Done |
| [CHO-146](chores/CHO-146-busy-backlog-tables-keep-unpadded-rows.md) | Busy backlog tables keep unpadded rows (live epics, archive index, epic and slice templates, threat model) | Done |
| [CHO-147](chores/CHO-147-operator-audit-log-review-script.md) | Read-only operator audit-log review script with ancestor/bucket discovery across `_AllLogs` views (EPC-023) | Done |
| [CHO-148](chores/CHO-148-emit-authz-refused-structured-api-security-event.md) | Emit allow-listed `authz.refused` and `platform.person_created` API security events (EPC-023) | Done |
| [CHO-150](chores/CHO-150-a-change-to-the-agent-guidance-can-be-measured.md) | A suite measures whether a change to the agent guidance, or another model, makes agents behave better: six behaviours first, on Claude Code and Antigravity | Done |

## Defects

<!-- prettier-ignore -->
| ID | Defect | Status |
| --- | --- | --- |
| [DEF-001](defects/DEF-001-roadmaps-heading-title-case.md) | The roadmaps heading is in Title Case | Done |
| [DEF-002](defects/DEF-002-header-home-link-name-on-phones.md) | On a phone, the header's home link is named without the word it shows | Done |
| [DEF-003](defects/DEF-003-refusal-shows-stale-text-or-restores-removed-roadmap.md) | After a refused publish, "Use theirs" can show older text, and a removed roadmap can come back | Done |
| [DEF-004](defects/DEF-004-pending-no-category-dropped-when-category-unlisted.md) | A pending "No category" is dropped, unwritten, once the roadmap's category leaves its list | Won't fix |
| [DEF-005](defects/DEF-005-about-form-shows-no-family-after-refresh.md) | An open About form shows "No family" after Refresh reads a co-lead's family | Done |
| [DEF-006](defects/DEF-006-a-refused-reconnect-drops-the-add-a-roadmap-dialog.md) | A reconnect Google refuses drops the "Add a roadmap" dialog and what was typed | Won't fix |
| [DEF-007](defects/DEF-007-status-panels-have-rounded-corners.md) | Status panels have rounded corners; cards and the About panel beside them are square | Done |
| [DEF-008](defects/DEF-008-focus-is-lost-after-add-a-roadmap-closes-in-safari.md) | Focus is lost when "Add a roadmap" closes, for a Product Lead who clicked it in Safari | Done |
| [DEF-009](defects/DEF-009-a-published-new-item-is-not-shown-when-the-read-after-it-fails.md) | A new item that was published is not shown when the read after the publish fails | Done |
| [DEF-010](defects/DEF-010-a-publishing-dialog-changes-what-it-shows-once-written.md) | A dialog that publishes changes what it shows once its changes are no longer pending | Done |
| [DEF-011](defects/DEF-011-an-edit-back-to-the-text-last-read-is-dropped-before-a-read-holds-a-publish.md) | An edit back to the text last read is dropped while a published edit waits for a read | Superseded |
| [DEF-012](defects/DEF-012-an-item-without-an-id-edited-again-before-a-read-is-reported-changed.md) | An item without an ID, edited again before a read holds its publish, is reported changed | Superseded |
| [DEF-013](defects/DEF-013-a-test-checks-the-roadmap-dialog-s-opening-focus-before-it-moves.md) | A test checks the roadmap dialog's opening focus before it has moved | Done |
| [DEF-014](defects/DEF-014-publish-roadmap-carries-its-dialog-and-outcome-to-another-roadmap.md) | "Publish roadmap" carries its dialog and outcome onto another roadmap's page | Done |
| [DEF-015](defects/DEF-015-a-write-the-editor-can-t-read-back-leaves-the-app-out-of-step.md) | A write the editor can't read back leaves the app out of step with the data source | Done |
| [DEF-016](defects/DEF-016-the-item-dialog-s-focus-tour-counts-a-focus-guard-as-a-stop.md) | The item dialog's focus tour counts a focus guard as a stop | Done |
| [DEF-017](defects/DEF-017-an-edit-made-while-a-publish-moves-its-item-is-reported-as-removed.md) | An edit made while a publish moves its item's row is reported as removed, for an item with no ID | Won't fix |
| [DEF-018](defects/DEF-018-reconnecting-on-a-roadmap-s-page-reads-the-roadmap-list-twice.md) | Reconnecting on a roadmap's page reads the roadmap list twice | Won't fix |
| [DEF-019](defects/DEF-019-the-compact-view-s-axe-check-fails-now-and-then-on-target-size.md) | The compact view's accessibility check fails now and then on target size | Won't fix |
| [DEF-020](defects/DEF-020-the-compact-view-s-press-on-a-row-test-fails-now-and-then.md) | The compact view's press-on-a-row test fails now and then | Done |
| [DEF-021](defects/DEF-021-the-roadmap-header-grows-for-a-frame-as-it-lets-go-on-scroll-up.md) | The roadmap header grows for a frame as it lets go on scroll up, moving the items | Done |
| [DEF-022](defects/DEF-022-page-tests-time-out-when-the-host-is-busy.md) | Page tests time out when the host is busy | Done |
| [DEF-023](defects/DEF-023-an-open-quick-add-title-is-lost-when-a-read-leaves-the-roadmap-with-no-items.md) | An open quick add title is lost when a read leaves the roadmap with no items | Won't fix |
| [DEF-024](defects/DEF-024-a-moved-item-test-moves-focus-before-the-publish-notice-takes-it.md) | A moved item test moves focus before the publish notice has taken it | Done |
| [DEF-025](defects/DEF-025-a-side-panel-test-measures-the-panel-before-it-has-slid-in.md) | A side panel test measures the panel before it has slid in | Done |
| [DEF-026](defects/DEF-026-a-pinned-dialog-scrolls-its-title-out-of-view.md) | A pinned dialog can be scrolled so its title leaves the screen, out of reach | Done |
| [DEF-027](defects/DEF-027-a-quick-add-test-looks-for-the-field-before-it-has-come-back.md) | A quick add test looks for the field before it has come back | Superseded |
| [DEF-028](defects/DEF-028-a-fresh-clone-gets-no-git-hooks-from-pnpm-install.md) | A fresh clone gets no Git hooks from `pnpm install` | Done |
| [DEF-029](defects/DEF-029-two-test-helpers-escape-only-some-regex-characters.md) | Two test helpers escape only some regex characters, so CodeQL keeps two high alerts open | Done |
| [DEF-030](defects/DEF-030-a-keyboard-move-test-presses-before-the-menu-has-focused-its-first-choice.md) | A keyboard move test presses before the menu has focused its first choice | Done |
| [DEF-031](defects/DEF-031-a-push-to-main-no-longer-deploys-the-editor.md) | A push to main no longer deploys the editor | Done |
| [DEF-032](defects/DEF-032-a-quick-add-test-still-misses-the-field-coming-back-after-expanding-again.md) | A quick add test still misses the field coming back, after expanding again | Done |
| [DEF-033](defects/DEF-033-the-editor-leaves-text-it-always-shows-in-one-language-unmarked.md) | The editor leaves text it always shows in one language unmarked | Done |
| [DEF-034](defects/DEF-034-no-check-runs-the-skill-scripts-tests.md) | No check runs the skill scripts' tests | Done |
| [DEF-035](defects/DEF-035-the-editors-layering-lint-misses-dynamic-imports.md) | The editor's layering lint misses `import()` and `import("…")` types | Done |
| [DEF-036](defects/DEF-036-the-sheets-replacement-runbook-describes-cors-and-browser-held-tokens.md) | The Sheets replacement runbook still describes CORS and a browser-held token | Done |
| [DEF-037](defects/DEF-037-the-editors-layering-lint-skips-files-that-are-not-typescript.md) | The editor's layering lint skips files under `src/` that are not `.ts` or `.tsx` | Done |
| [DEF-038](defects/DEF-038-a-publish-test-waits-for-the-outcome-notices-focus-and-does-not-get-it.md) | A publish test waits for the outcome notice's focus and does not get it | Done |
| [DEF-039](defects/DEF-039-dependabot-cannot-update-the-apis-locked-dependencies.md) | Dependabot cannot raise updates of the API's locked dependencies | Done |
| [DEF-040](defects/DEF-040-a-422-lists-every-error-however-many-a-body-has.md) | A small request can get a much larger 422, which lists every error (EPC-022) | Done |
| [DEF-041](defects/DEF-041-the-editors-status-messages-quote-english-it-cannot-mark.md) | The editor's status messages quote English it cannot mark | Won't fix |
| [DEF-042](defects/DEF-042-the-editors-fields-hold-english-with-no-lang.md) | The editor's fields hold English with no lang | Won't fix |
| [DEF-043](defects/DEF-043-unbounded-collections-in-request-models-can-exhaust-memory-during-validation.md) | Unbounded collections in request models can exhaust memory during validation (EPC-022) | Done |
| [DEF-044](defects/DEF-044-the-api-mode-editor-describes-itself-as-a-google-account-tool.md) | The API-mode editor describes itself as a tool for a connected Google account | Done |
| [DEF-045](defects/DEF-045-most-check-constraints-carry-their-prefix-twice.md) | Most CHECK constraints carry their prefix twice (EPC-026) | Done |
| [DEF-046](defects/DEF-046-the-api-mode-editor-names-google-and-the-spreadsheet-in-its-roadmap-messages.md) | The API-mode editor names Google and the spreadsheet in its roadmap messages (EPC-027) | Done |
| [DEF-047](defects/DEF-047-cloud-build-refuses-the-pipelines-triggers-on-its-own-topic.md) | Cloud Build refuses the pipeline's triggers on its own topic, so `dev` cannot be bootstrapped (EPC-023) | Done |
| [DEF-048](defects/DEF-048-dev-s-sidecars-listen-where-cloud-run-s-probes-cannot-reach.md) | `dev`'s sidecars listen where Cloud Run's startup probes cannot reach, so `dev` never starts (EPC-023) | Done |
| [DEF-049](defects/DEF-049-an-iap-accessor-with-a-capital-letter-fails-policy-check.md) | An IAP accessor with a capital letter fails `policy-check`, so `deploy-dev` stays closed (EPC-023) | Done |
| [DEF-050](defects/DEF-050-deploy-dev-cannot-update-dev-without-reading-its-postgresql-image.md) | `deploy-dev` cannot update `dev`, since it cannot read `dev`'s PostgreSQL image (EPC-023) | Done |
| [DEF-051](defects/DEF-051-deploy-dev-fails-with-a-traceback-not-a-reason-when-a-read-fails-early.md) | `deploy-dev` fails with a traceback, not a reason, when a read fails early (EPC-023) | Done |
| [DEF-052](defects/DEF-052-the-tcp-user-timeout-test-fails-now-and-then-on-rollback-after-disconnect.md) | The `tcp_user_timeout` test fails now and then on rollback during cleanup | Done |
| [DEF-053](defects/DEF-053-a-publication-can-start-before-the-one-it-supersedes.md) | A publication can start before the one it supersedes (EPC-026) | Done |
| [DEF-054](defects/DEF-054-infra-apply-fails-on-commit-guard-cleanup-and-probes-bucket-layout.md) | `infra-apply` fails on `commit-guard` temp-dir cleanup and probes bucket layout (EPC-023) | Done |
| [DEF-055](defects/DEF-055-the-phone-jump-to-heading-focus-check-fails-now-and-then-under-load.md) | The phone jump-to-heading focus check fails now and then under load | Done |
| [DEF-057](defects/DEF-057-the-over-long-new-item-test-times-out-under-load.md) | The over-long new item test times out under load | Done |
| [DEF-058](defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md) | API mode says the public site shows a publish after its next nightly update (EPC-027) | Done |
| [DEF-059](defects/DEF-059-two-repository-script-tests-fail-now-and-then-under-host-load.md) | Two repository script tests fail now and then under host load | Won't fix |
| [DEF-061](defects/DEF-061-the-trivy-scan-s-test-passes-a-scan-step-that-swallows-its-exit-status.md) | The Trivy scan's test passes a scan step that swallows its exit status | Done |
| [DEF-062](defects/DEF-062-the-infra-tests-stay-green-without-deploy-devs-provenance-refusal-and-three-other-guards.md) | The infra tests stay green without deploy-dev's provenance refusal and three other guards | Done |
| [DEF-064](defects/DEF-064-policy-check-would-log-a-malformed-access-token-in-its-crash.md) | policy-check would log a malformed access token in its crash | Done |
| [DEF-065](defects/DEF-065-organisation-codes-the-api-admits-can-fail-the-public-sites-sync.md) | Organisation codes the API admits can fail the public site's sync (immutable `organisations.key`) | Done |
| [DEF-068](defects/DEF-068-a-database-url-the-driver-refuses-stops-the-api-with-a-traceback.md) | A database URL the driver refuses stops the API with a traceback | Done |
| [DEF-070](defects/DEF-070-pinned-notices-clip-the-bottom-of-the-focus-outline.md) | Pinned notices clip the bottom of the focus outline | Done |
| [DEF-071](defects/DEF-071-the-members-page-show-all-and-show-fewer-toggle-looks-like-a-roadmap-link.md) | The Members page `Show all` and `Show fewer` toggle looks like another roadmap link (EPC-027) | Done |
| [DEF-072](defects/DEF-072-collapsed-navigation-rail-indents-roadmaps-with-narrower-initials.md) | Roadmap entries with narrower initials appear indented in the collapsed navigation rail | Done |
| [DEF-074](defects/DEF-074-self-unassignment-freshness-check-drops-same-millisecond-rereads.md) | Self-unassignment freshness check drops a re-read that finishes within the same millisecond (EPC-027) | Done |
| [DEF-077](defects/DEF-077-org-policy-check-rejects-managed-key-and-expanded-uk-location-policies.md) | `infra/org-policies.json` rejects managed key-creation and expanded UK location policies (EPC-023) | Done |
| [DEF-078](defects/DEF-078-the-api-scripts-port-test-fails-when-its-mock-stub-starts-slowly.md) | The API script's port test fails when its mock's stub starts slowly | Done |
| [DEF-079](defects/DEF-079-bootstrap-sql-rejects-cloudsqlsuperuser-on-rerun.md) | `bootstrap.sql` rejects `cloudsqlsuperuser` on any second run in Cloud SQL PG18 (EPC-023) | Done |
| [DEF-080](defects/DEF-080-gcloud-in-dev-s-pipeline-asks-for-an-id-token-it-is-refused.md) | `gcloud` in `dev`'s pipeline asks for an ID token it is refused, on every build (EPC-023) | Done |
