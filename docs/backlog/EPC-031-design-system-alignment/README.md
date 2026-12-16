# EPC-031: Design system alignment — share DHCW tokens without tying either app to Tailwind

- **Status**: Active — token source and public migration agreed; the editor decision awaits public results
- **Progress**: 2 of 28 terminal; next selectable: STY-201
- **Binding ADRs**: ADR-005, ADR-008, ADR-010, ADR-016, ADR-022

## Summary

The editor copies design values from DHCW; the public site keeps its own palette.
DHCW now publishes machine-readable values. Use them once for both apps while
keeping staff editing compact and public reading accessible without JavaScript.
Separate the public design choices from the move to native CSS and CSS Modules.
Use the public site's results to decide whether to proceed with the editor.
The stories cover that migration through removal of Tailwind, not just a trial.

## Owner decisions waiting

- [STY-099](../EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md#acceptance-criteria) — after STY-201, choose density and focus treatments from prototypes, then approve both apps' visuals and exceptions. Shell components stay separate.
- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — after the public trial, proceed with the editor, address gaps first or keep Tailwind?

## Findings

Audited at `2ea581eb` on 2026-12-16.

| Surface                          | Current styling                            | What a change risks                                  |
| -------------------------------- | ------------------------------------------ | ---------------------------------------------------- |
| Public finding and reading       | 35 TSX files with class hooks              | Prerender, reflow and download budgets               |
| Staff editing and administration | 160 such files, 84 in the roadmaps feature | Focus, dark mode, dense layouts and editing controls |

### F1 — The editor checks a copy of a source DHCW now publishes

[STY-199's source comparison](../_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#source-comparison)
maps the editor's GitHub v0.1.113 port and the public palette to npm 1.8.0.
Tag colours moved into JSON; dashboard colours still need component checks.
The monospace stack changed under the same name. Compare roles as well as
values: even DHCW's header and footer Sass differ from its named site roles.

### F2 — Matching brands is different from sharing components

`rg 'focus|yellow' apps/public-site/src/index.css apps/editor/src/styles/globals.css`
shows different focus treatments. The public site cannot assume the editor's
JavaScript or density. DHCW's [dark theme](https://github.com/DHCW-Digital-Health-and-Care-Wales/dhcw-design-system/blob/v1.8.0/README.md#dark-mode-placeholder)
is a placeholder, not a replacement for the editor's tested colours.

### F3 — Replacing utilities also replaces safeguards

Reproduce the table with `git grep -lE 'className|\bcn\(' -- 'apps/*/src/*.tsx' ':!*test*'`
grouped by app and feature. These are candidates, not a count of Tailwind users.
`rg 'tailwind|focus|primitive' apps/editor/build apps/editor/src/lib/utils.ts`
shows the cost of class merging and enforcement. CSS Modules might simplify
component states but local names alone cannot enforce design tokens or focus.

## Design

1. Generate shared CSS custom properties and semantic mappings at build time.
   Switch the editor without changing its rendered styles or requiring a
   decision on Tailwind (F1).
2. Review all deviations in both apps in EPC-029's first adoption round. Move
   the public site to CSS Modules in stages, comparing each surface against
   the approved design (F2).
3. Decide on the editor separately. If approved, establish equivalent checks
   before converting controls, layouts and features, then remove the tooling (F3).
4. **Unchanged:** React and Base UI behaviour, component APIs, content, navigation,
   permissions, data sources and what the editor writes or publishes.

## Shared assumptions and contracts

### Decision boundaries

[ADR-022](../../adr/ADR-022-share-dhcw-design-tokens.md) governs the source
and adoption process across this epic. ADR-010's editor safeguards stand.
[STY-202](STY-202-public-site-shell.md#decisions) commits the public
site to removing Tailwind after STY-099. ADR-005 still requires Tailwind in
the editor. STY-206 decides the editor migration separately.

### Styles during migration

If DHCW publishes a compatible standalone token stylesheet, assess it before
maintaining a local generator. Apply [ADR-022's review process](../../adr/ADR-022-share-dhcw-design-tokens.md#review-and-adoption)
monthly and on each upgrade, separately from adopting visible changes.

Component styles use semantic tokens, native layout and selectors in CSS
Modules; global CSS owns document defaults and shared accessibility rules. Keep
one owner for each migrated rule, including during coexistence with Tailwind's
reset. A migrated surface must also work after that reset disappears. Retire its
old utilities in the same change. Keep checks on unmigrated code.

Once STY-202 is on the default branch, new standalone public components use
CSS Modules. Keep an existing component's styling system until its surface moves.
Check both systems automatically throughout the transition. Keep deliberate
visual improvements separate from the migration.

### Editor safeguards

- Keep `@base-ui/react` as the upgradable behaviour layer for interactive
  primitives. The editor owns its typed shadcn wrappers, variants and documented
  deviations, not a fork of keyboard, focus, positioning or dismissal logic.
  Keep labels and announcements in React's typed English and Welsh catalogues.
- Preserve the staff adaptations through STY-201: 16/24 body type, 32px main
  headings, 40px and 32px buttons, multi-field forms, page notices rather than
  toasts and the resizable navigation. STY-099 reviews these deviations,
  including staff density, for explicit owner approval. Later migrations
  preserve the approved baseline.
- Treat each existing design check as a requirement, not a Tailwind dependency.
  Before retiring it, demonstrate the equivalent failure on the new path or
  show why the invalid state can no longer be expressed. A passing axe scan or
  a matching screenshot alone cannot establish this.

### Evidence for each surface

Compare the same data before and after in English and Welsh, on desktop and phone,
including long labels, keyboard focus, reduced motion and reflow at 320 CSS px
and 400% zoom. Check computed styles and accessible behaviour, not class names or
pixel baselines. Publish paired screenshots for visible changes.

- **Public:** keep prerendered content and links usable without JavaScript, exercise
  enhanced interactions with it, check axe and `pnpm site:lighthouse` against
  unchanged budgets (100,000 script, 30,000 stylesheet, 250,000 total bytes).
  Record and explain every regression, even within budget. Apply
  [EPC-029's owner review](../EPC-029-public-site-dhcw-design-tokens/delivery-notes.md)
  for any change to what readers see.
- **Editor:** preserve light and dark first paint and focus treatments. Keep
  automated contrast calculations on resolved values in both themes: text
  at least 4.5:1, required control boundaries and focus at least 3:1, including
  both parts of the focus indicator, changed fills and the navy header. Pair
  these with component tests and Playwright keyboard, focus and axe checks.
  Cover Sheets and API modes where they differ.

## Stories

| ID      | Story                                                                                                              | Area                         | Depends on                                  | State |
| ------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------- | ----- |
| STY-199 | [Agree the token source](../_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md)            | Docs                         | —                                           | ✅    |
| STY-200 | [Generate shared CSS from DHCW tokens](../_archive/EPC-031-design-system-alignment/STY-200-generate-shared-css.md) | Infrastructure + CI/CD       | STY-199                                     | ✅    |
| STY-201 | [Switch the editor's token source](STY-201-editor-token-source.md)                                                 | Features/UI                  | STY-200                                     |       |
| STY-230 | [Measure the public baseline and prove the checks](STY-230-public-baseline-and-checks.md)                          | Infrastructure + Features/UI | STY-099                                     |       |
| STY-202 | [Style the public shell with CSS Modules](STY-202-public-site-shell.md)                                            | Features/UI                  | STY-230                                     |       |
| STY-203 | [Find a public roadmap](STY-203-public-roadmap-discovery.md)                                                       | Features/UI                  | STY-202                                     |       |
| STY-231 | [Read and filter shared roadmap content](STY-231-public-roadmap-content.md)                                        | Features/UI                  | STY-202                                     |       |
| STY-204 | [Read the horizon and list views](STY-204-public-roadmap-reading.md)                                               | Features/UI                  | STY-231                                     |       |
| STY-205 | [Build the public site without Tailwind](STY-205-remove-public-tailwind.md)                                        | Infrastructure + Features/UI | STY-203, STY-204                            |       |
| STY-206 | [Decide on the editor migration](STY-206-decide-on-editor-migration.md)                                            | Docs                         | STY-201, STY-205                            |       |
| STY-232 | [Prove editor style checks on fixtures](STY-232-editor-style-checks.md)                                            | Infrastructure + Features/UI | STY-206                                     |       |
| STY-207 | [Admit the first module and migrate buttons](STY-207-editor-css-foundations.md)                                    | Features/UI + Infrastructure | STY-232                                     |       |
| STY-208 | [Migrate fields and feedback](STY-208-editor-fields-and-feedback.md)                                               | Features/UI                  | STY-207                                     |       |
| STY-209 | [Migrate dialogs, confirmations and panels](STY-209-editor-overlays.md)                                            | Features/UI                  | STY-207                                     |       |
| STY-233 | [Migrate menus, hints and disclosures](STY-233-editor-menus-and-disclosures.md)                                    | Features/UI                  | STY-207                                     |       |
| STY-234 | [Navigate and resize the editor](STY-234-editor-navigation.md)                                                     | Features/UI                  | STY-208, STY-209, STY-233                   |       |
| STY-210 | [Use shared page controls and notices](STY-210-editor-shell.md)                                                    | Features/UI                  | STY-234                                     |       |
| STY-211 | [Sign in and recover a session](STY-211-editor-access.md)                                                          | Features/UI                  | STY-210                                     |       |
| STY-212 | [Find roadmaps in the editor](STY-212-editor-lists.md)                                                             | Features/UI                  | STY-210                                     |       |
| STY-235 | [Accept invitations and use Account](STY-235-editor-account-and-invitations.md)                                    | Features/UI                  | STY-211                                     |       |
| STY-236 | [Manage members, invitations and assignments](STY-236-editor-members.md)                                           | Features/UI                  | STY-211, STY-212                            |       |
| STY-237 | [Manage families and read shared lists](STY-237-editor-shared-lists.md)                                            | Features/UI                  | STY-212                                     |       |
| STY-213 | [Navigate roadmap details and see assigned leads](STY-213-editor-roadmap-detail.md)                                | Features/UI                  | STY-212                                     |       |
| STY-238 | [Switch between item cards and compact rows](STY-238-editor-item-views.md)                                         | Features/UI                  | STY-213                                     |       |
| STY-214 | [Edit roadmaps and items](STY-214-editor-forms.md)                                                                 | Features/UI                  | STY-238                                     |       |
| STY-215 | [Move items and review changes before publishing](STY-215-editor-review-and-publishing.md)                         | Features/UI                  | STY-238                                     |       |
| STY-239 | [Prove both apps are ready to lose Tailwind](STY-239-tailwind-removal-readiness.md)                                | Infrastructure + Features/UI | STY-214, STY-215, STY-235, STY-236, STY-237 |       |
| STY-216 | [Retire Tailwind from the workspace](STY-216-retire-tailwind.md)                                                   | Infrastructure + Features/UI | STY-239                                     |       |

## Sequencing

STY-199 → STY-200 → STY-201 → [EPC-029](../EPC-029-public-site-dhcw-design-tokens/README.md)'s
STY-099. Interactive prototypes follow the unchanged editor baseline; owner
approval precedes full adoption. STY-230 measures the approved public site
and proves the checks before STY-202 moves the frame. Discovery (STY-203) can run
alongside reading (STY-231 → STY-204). Both finish before STY-205.

STY-206 needs both apps on shared tokens and the public results. Only a
recorded **proceed** opens STY-207–STY-216 and STY-232–STY-239. Prove the
checks in STY-232 before admitting the first module in STY-207.

```mermaid
flowchart TB
  STY-206 --> STY-232 --> STY-207
  STY-207 --> STY-208 & STY-209 & STY-233
  STY-208 & STY-209 & STY-233 --> STY-234 --> STY-210
  STY-210 --> STY-211 & STY-212
  STY-211 --> STY-235
  STY-211 & STY-212 --> STY-236
  STY-212 --> STY-237 & STY-213
  STY-213 --> STY-238 --> STY-214 & STY-215
  STY-214 & STY-215 & STY-235 & STY-236 & STY-237 --> STY-239 --> STY-216
```

Recheck the size of STY-214 and STY-215 if new drafting screens land.
Include new surfaces in their owning story or split them out before
STY-239 checks readiness. STY-216 removes the last reset and tooling together.

## Out of scope

- A redesign, new copy, a shared React library or adopting DHCW's full stylesheet,
  scripts or experimental dark palette. STY-099 owns the public design questions.
- Changes to data formats, sign-in, editing or publishing behaviour.

## Defects

None.

## Related

- [Original alignment analysis and outcome](../../analysis/dhcw-design-system-alignment.md#outcome),
  [EPC-003](../_archive/EPC-003-dhcw-design-alignment/README.md)
- [ADR-005](../../adr/ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md),
  [ADR-008](../../adr/ADR-008-internationalisation-english-and-welsh.md),
  [ADR-010](../../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-016](../../adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md)
