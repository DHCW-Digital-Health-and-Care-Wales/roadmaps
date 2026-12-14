# Analyses

Investigations written to reach a decision (`docs/AGENTS.md`, _Analyses_). A decided one
ends in an _Outcome_ naming the ADR or records its decisions went to, and settled UX
analyses still referenced by live work open with `## Settled design`: read that top block
first and open the sections below only when changing that design or resolving a conflict.
A folder beside a UX analysis holds its mock-ups or prototype.

## Security, architecture and design

| Analysis                                                        | What it covers                                                                                                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [Identity and authorisation](identity-and-authorisation.md)     | Sign-in, sessions, tenancy and permissions for the API; decided in ADR-018 and ADR-019                                                       |
| [Identity threat model](identity-threat-model.md)               | STRIDE threat model of sign-in, sessions, invitations, linking and tenant isolation, with its residual risks and the cyber security sign-off |
| [DHCW design system alignment](dhcw-design-system-alignment.md) | Porting the DHCW design system's tokens to the editor; decided in ADR-010                                                                    |

## Data formats

| Analysis                                       | What it covers                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Roadmap index format](roadmaps-tab-format.md) | The spreadsheet's first tab, one row per roadmap, as the public site reads it; ADR-009 |
| [Roadmap tab format](roadmap-tab-format.md)    | A roadmap's own tab of items, as the public site reads it; ADR-011                     |

## UX

| Analysis                                                                                          | What it covers                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Adding a roadmap](add-a-roadmap-ux-analysis.md)                                                  | Adding a roadmap and its items                                                                                                                                                                                                 |
| [More ways to add an item](add-items-ux-analysis.md)                                              | Quick add and the other ways to add an item                                                                                                                                                                                    |
| [API-mode sign-in and Account](api-sign-in-and-account-ux-analysis.md)                            | API mode's shell, sign-in, Account page and session expiry                                                                                                                                                                     |
| [Assigned-roadmaps visibility](assigned-roadmaps-visibility-ux-analysis.md)                       | API-mode assigned-roadmaps visibility on the Roadmap list & Account                                                                                                                                                            |
| [Invitation acceptance](invitation-acceptance-ux-analysis.md)                                     | API mode's single-use invitation preview, acceptance and errors                                                                                                                                                                |
| [Item details](item-details-ux-analysis.md)                                                       | Editing an item's nested list of details                                                                                                                                                                                       |
| [Item tags](item-tags-ux-analysis.md)                                                             | Editing an item's tags                                                                                                                                                                                                         |
| [Members, invitations and roadmap assignments](members-and-assignments-ux-analysis.md)            | API-mode Members directory, invitations and roadmap assignments                                                                                                                                                                |
| [Moved item indicator](moved-item-indicator-ux-analysis.md)                                       | Showing where a moved item went                                                                                                                                                                                                |
| [Navigation sidebar](navigation-sidebar-ux-analysis.md)                                           | The shell's navigation: search, closing families, a draggable width                                                                                                                                                            |
| [Page headers](page-headers-ux-analysis.md)                                                       | The tops of the roadmap list and a roadmap's page                                                                                                                                                                              |
| [Private edits, Save to shared draft and draft status cue](scratch-and-draft-save-ux-analysis.md) | API-mode live private scratch, Save to shared draft, secondary Save and publish and detail status cue (shared world: [roadmap-drafting-and-publishing-ux-sample-world.md](roadmap-drafting-and-publishing-ux-sample-world.md)) |
| [Removing a published item](remove-a-published-item-ux-analysis.md)                               | Removing an item the public site shows                                                                                                                                                                                         |
| [Reordering items](reorder-items-ux-analysis.md)                                                  | Reordering a placement's items                                                                                                                                                                                                 |
| [Compact view](roadmap-compact-view-ux-analysis.md)                                               | A compact view of a roadmap's page                                                                                                                                                                                             |
| [Roadmap page shell](roadmap-page-shell-ux-analysis.md)                                           | A roadmap page's shell                                                                                                                                                                                                         |

## Delivery runs

`delivery-runs/` holds one summary per orchestrated delivery run, in the shape of
`delivery-runs/_template.md`. Files are named `YYYY-MM-DD-<slug>.md`, so the newest sort
last: `ls docs/analysis/delivery-runs`.
