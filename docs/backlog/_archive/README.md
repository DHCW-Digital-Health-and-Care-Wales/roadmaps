# Archived backlog

The records in a terminal status: stories in their epic's folder, then
[chores](chores/), [defects](defects/) and [slices](slices/), each file named by its ID and
title. `pnpm backlog EPC-<nnn>` lists everything in one epic with its status. Live work is in
[the backlog](../README.md).

## Epics

An epic moves here once all its records are terminal; an `EPC-` folder without a `README.md`
holds the closed stories of a live epic.

- [EPC-001 Bootstrap](EPC-001-bootstrap/README.md): tooling, domain, Google auth and
  Sheets, i18n, app shell, roadmaps, E2E, CI/CD, final verification
- [EPC-002 Roadmap list from the roadmap index](EPC-002-roadmap-list-from-roadmaps-tab/README.md):
  list the roadmaps the public site lists, with their information, grouped by family
- [EPC-003 DHCW design alignment](EPC-003-dhcw-design-alignment/README.md): DHCW tokens,
  type and focus; lint-enforced tokens; DHCW components, shell and logo; on-screen
  failures and a session warning; look checks without screenshots
- [EPC-004 Roadmap items](EPC-004-roadmap-items/README.md): model a roadmap item from
  every column, read a roadmap's items by header, and show them on its page under the six
  placements
- [EPC-005 Editing](EPC-005-editing/README.md): item identity, a write that refuses on a
  co-lead's conflict, an "About this roadmap" block, editing in place with one publish per
  roadmap, and conflict review
- [EPC-006 Product families and colours](EPC-006-product-families-and-colours/README.md):
  families and categories defined once in their own tabs, chosen per roadmap, managed in
  one page, out-of-step rows fixed
- [EPC-007 Item placement and organisations](EPC-007-item-placement-and-organisations/README.md):
  move an item between horizons and sections; organisations served by the repository,
  listed, and chosen per item
- [EPC-008 Publishing and freshness](EPC-008-publishing-and-freshness/README.md): publish
  or unpublish a roadmap from its page, refused when the public sync would fail; set its
  Last updated date
- [EPC-009 Item tags](EPC-009-item-tags/README.md): add, rename and remove an item's tags
  in its edit form, offered the tags the roadmap's other items carry (editor B chosen from
  four prototypes); Tags and Organisations open on request in the form
- [EPC-010 Item details](EPC-010-item-details/README.md): write, nest, reorder and remove
  an item's details, the nested list the public site shows under “What this covers”, in
  its edit form (editor A, an outline, chosen from three prototypes)
- [EPC-012 App shell and navigation](EPC-012-app-shell-and-navigation/README.md): keep a
  roadmap's controls and pending changes in view, jump between its placements, move
  between roadmaps from the shell, see unpublished changes app-wide, a quieter header, and
  reconnect from the action that needs it
- [EPC-013 Tidy page tops](EPC-013-tidy-page-tops/README.md): one stack on one left edge
  at the top of the roadmap list and a roadmap's page, one row of controls at the top and
  once scrolled, no back links (design G of the page headers UX analysis)
- [EPC-014 A navigation that scales](EPC-014-a-navigation-that-scales/README.md): search
  the navigation, close families one at a time or all together, show only the roadmaps
  with unpublished changes, and drag its width (the navigation UX analysis's prototype)
- [EPC-015 A quieter top to a roadmap's page](EPC-015-a-quieter-roadmap-page-top/README.md):
  the top of a roadmap's page in three rows (actions on the title's row, one line of facts
  ending in "Product details", the jump control), one Not published notice, a dismissible
  Beta banner
- [EPC-016 A roadmap's items at a glance](EPC-016-a-roadmaps-items-at-a-glance/README.md):
  a card cuts a field that runs past three lines, with "Show more"; a compact view shows
  items as rows, chosen by a switch beside Add an item and kept on the device (designs A,
  D, G of the compact view UX analysis)
- [EPC-017 Closing a dialog from its top](EPC-017-closing-a-dialog-from-its-top/README.md):
  a close button (X) at the top right of a dialog, in view as it opens on a phone, closing
  as Cancel does
- [EPC-019 Edit panels that keep their buttons in view](EPC-019-edit-panels-that-keep-their-buttons-in-view/README.md):
  pin a dialog's title and buttons while its form scrolls (not on a phone or a short
  window), trial editing in a right-hand side panel, then settle on one shared `SidePanel`
  shell and remove the dialog toggle
- [EPC-020 Icons before Tags and Organisations](EPC-020-icons-before-tags-and-organisations/README.md):
  a tag icon before "Tags" and a building-complex icon before "Organisations" on cards,
  compact rows, the item forms, the conflict review, "What changes" and the Families page;
  decorative only
- [EPC-021 A "Jump to" menu that lines up](EPC-021-a-jump-to-menu-that-lines-up/README.md):
  in the "Jump to" menu, every row keeps the dot's place and the unplaced warning takes
  the tick's, so names, counts and dots line up whatever is edited; the links from 768px
  stay as they are
- [EPC-022 Monorepo and backend foundation](EPC-022-monorepo-and-backend-foundation/README.md):
  a monorepo renamed `roadmaps` (`apps/editor`, `apps/public-site`, `apps/api`), the
  public site aligned with the editor's code conventions, and the FastAPI + PostgreSQL 18
  skeleton, migrations harness, OpenAPI contract and tracing
- [EPC-024 Tenancy, sign-in and optional API mode](EPC-024-tenancy-sign-in-and-optional-api-mode/README.md):
  threat model, tenancy and access schema, seeder, platform CLI, route authorisation,
  sign-in and sessions, and the editor's optional API mode with its single-tenant shell
  and Account page
- [EPC-029 Public site DHCW design tokens](EPC-029-public-site-dhcw-design-tokens/README.md):
  shared public tokens and the cross-app exception register
