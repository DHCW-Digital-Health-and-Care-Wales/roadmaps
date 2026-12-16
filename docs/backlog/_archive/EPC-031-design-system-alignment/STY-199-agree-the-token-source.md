# STY-199: Agree how both apps take design values from DHCW

- **Status**: Done — ADR-022 records the source and review process; neither app changes here
- **Type**: Docs
- **Area**: Docs
- **Epic**: [EPC-031-design-system-alignment](../../EPC-031-design-system-alignment/README.md)
- **Depends on**: none
- **Binding ADRs**: ADR-005, ADR-010, ADR-016
- **Suggested model**: Opus — separates two architecture decisions across apps
- **Delivered**: _(PR link in merge history)_

## Summary

Document how both apps share DHCW's published design values and use its
named roles by default. Identify every deviation and how it will be reviewed.
Changing the source changes neither app's appearance and does not decide
whether either app keeps Tailwind.

## Acceptance criteria

### S1: Both apps have a named source for each role

**Given** the editor's copied values and the public palette
**When** the two are compared with the proposed pinned DHCW release
**Then** the comparison distinguishes exact matches, renamed or changed values,
missing component styles and intentional local choices
**And** names the owner of each exception, including dashboard navigation, dark
mode and the public focus decision in STY-099.

### S2: The decision can be applied without guessing

**Given** the owner's answer to Q1
**When** the decision is recorded
**Then** the ADRs and index identify the accepted source, sharing boundary,
upgrade review, treatment of gaps and any rules replaced
**And** ADR-005's editor styling choice stands; if the source is declined,
identify the dependent work that needs replanning before selection.

### S3: Review and adoption are separate (owner, grilling rounds 2–3, Q3–Q8)

**Given** the initial comparison, a monthly review or a version upgrade
**When** a maintainer follows the recorded process
**Then** they can compare both apps with upstream, including previously missing
or experimental values, and account for every deviation
**And** the process identifies the separate adoption PR, its before/after
evidence and the approval needed to retain each exception.

## Decisions

- **D1** (agent, 2026-12-16, review): include ADR-010's dark-mode rationale in
  S2. The assessed release has an experimental palette, not a supported substitute
  for the editor's own tested values.
- **D2** (owner, 2026-12-16, round 1 Q1a): generate shared CSS at build time
  from selected colour, spacing and typography JSON in `dhcw-design-system`
  pinned to npm `1.8.0`, not the manual port. STY-200 supplies it; STY-201
  switches the editor. ADR-005's styling choice stands.
- **D3** (owner, 2026-12-16, round 2 Q2b, round 3 Q5a): share semantic roles,
  not just raw values. Use DHCW's specified roles by default across colour,
  typography and spacing. An app-specific override needs a reason and owner
  approval, including staff-density adaptations.
- **D4** (owner, 2026-12-16, round 2 Q2b): settles S1's focus colour for both
  apps. Use `nhswales-focus-colour` (`#ffeb3b` in 1.8.0), not an opt-in.
  STY-099 changes the public yellow and reviews the indicator treatment.
  Keep a contrasting dark part: yellow alone is only 1.22:1 against white.
- **D5** (owner, 2026-12-16, round 2 Q3a): automatically compare copied
  component values absent from JSON against the pinned source, including
  the dashboard active colour and divider. Keep intentional editor differences
  such as dark colours and the current monospace stack local and tested.
- **D6** (owner, 2026-12-16, round 2 Q4a, round 3 Q6a): review all deviations
  against upstream monthly and on every deliberate upgrade. Show old and new
  values and affected uses. A version bump alone must not change either UI.
- **D7** (owner, 2026-12-16, round 3 Q7a–Q8a): start with 1.8.0. After the
  source switch, [STY-099](../../EPC-029-public-site-dhcw-design-tokens/STY-099-the-public-site-takes-the-dhcw-design-tokens.md)
  is the first adoption round. For each review with actionable differences,
  one separate PR covers both apps with before/after comparisons and adopts
  or explicitly justifies retaining every deviation for owner approval.
- **D8** (agent, 2026-12-16, review): keep the old editor pin until STY-201.
  Its drift test requires copied values to equal that tag, so accepting a
  changed stack in a grouped upgrade would defeat D5–D6 before the switch.

## Delivery

### Departures

None.

### Contract for dependents

[ADR-022](../../../adr/ADR-022-share-dhcw-design-tokens.md) replaces the manual
source, not the approved appearance. STY-200 owns the shared mappings and
upgrade checks. STY-201 owns the editor exceptions and preserves them through
the switch. STY-099 owns public mapping and the first review of **both** apps;
the owner decides which exceptions to retain. The comparison below is the
starting inventory, not approval or a second palette.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                    |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | [Source comparison](#source-comparison) against the published npm archive, including the component sources outside JSON.                                                                                                   |
| S2       | ADR-022 and the [ADR index](../../../adr/README.md) identify the partial replacement; ADR-010 retains the editor safeguards and ADR-005 its stack.                                                                         |
| S3       | [Review and adoption](../../../adr/ADR-022-share-dhcw-design-tokens.md#review-and-adoption): a changed stack stays local, a moved dashboard value triggers comparison, and neither can change the screen in an upgrade PR. |

#### Source comparison

Audited at `839111d5` against the [npm release](https://www.npmjs.com/package/dhcw-design-system/v/1.8.0).
Run `npm pack --ignore-scripts dhcw-design-system@1.8.0` in a scratch directory
and unpack it. Under `package/src/`, compare `tokens/*.tokens.json` by name and resolved
`$value`, following `{name}` references. Ignore formatting, not units, font
order or role. For example, `nhsw-colour-input-border` references
`nhswales-secondary-border-colour`; it is not the decorative grey border.

**Editor — STY-201.** In `apps/editor/src/styles/globals.css` compare each
`--nhsw-*` by its trailing source comment, not by stripping the CSS prefix.
The GitHub v0.1.113 port has 51 entries:

- **34 unchanged names and values.** All 18 references under `_colours.scss`
  map to `colours.tokens.json` by dropping `$` (text, links, buttons and
  shadows, page backgrounds, borders, choice hover and both focus colours).
  In `typography.tokens.json` the same rule covers `nhsw-font-family-base`,
  `nhsw-font-weight-bold` and both `nhsw-font-size-*` and `nhsw-line-height-*`
  for h1–h5 and body `-mobile`, plus `body-extra-small`.
- **11 moved, same values.** `components/content/_tag.scss` now uses
  `nhsw-colour-tag-{grey,blue,green,yellow,red}-{background,text}` for the
  five status pairs (local `ink` means `text`) and
  `nhsw-colour-tag-pink-background` for the editor's dark link hover.
  Use JSON, not a parser expecting literal colours in those blocks.
- **One unchanged name, different value.** `nhsw-font-family-monospace` adds
  Menlo after Fira Code, Segoe UI Mono after Cascadia Mono and Liberation Mono
  after Consolas. Keep the invitation input's current stack ending in Courier
  New and `monospace` to avoid changing metrics.
- **Five absent from JSON, unchanged in source.** Keep automated comparisons
  for all five, not just the dashboard. A `4px` space is not a radius.

| Editor role                            | 1.8.0 source outside JSON                                                   | Matching value                   |
| -------------------------------------- | --------------------------------------------------------------------------- | -------------------------------- |
| `--sidebar-accent` (current and hover) | `components/site/_dashboard.scss` `$nhsw-dashboard-nav-active`              | `#0056b3`                        |
| `--sidebar-border`                     | Same file, `$nhsw-dashboard-nav-divider`                                    | `rgba(255, 255, 255, 0.2)`       |
| `--popup-shadow`                       | `components/forms/_date-picker.scss` `.nhsw-date-picker__dialog` box-shadow | `0 4px 12px rgba(0, 0, 0, 0.15)` |
| `--overlay`                            | `components/content/_timeout-modal.scss` `&::backdrop` background-color     | `rgba(11, 12, 12, 0.6)`          |
| `--radius`                             | `foundations/_button-base.scss` `nhsw-button-base` border-radius            | `4px`                            |

**Editor choices — preserve in STY-201, review in STY-099.** Matching a
primitive does not make its use standard:

- The whole `.dark` mapping is local, including inverted status pairs, swapped
  button blues, navy page and inherited header, sidebar and focus. The three
  `--app-dark-*` values are surface `#13233c`, link `#8ab8e6` and destructive
  text `#f0857a`. The experimental dark JSON instead gives `#17232d` for
  `nhswales-page-background-white`, `#8cc2ff` for links and `#b8261b` for
  delete buttons. These are not interchangeable roles. Keep testing contrast
  in both themes, not equality with the placeholder.
- `@theme inline` prepends the self-hosted Roboto Variable and uses mobile
  type at every width (body 16/24, h1 32/38 instead of desktop 19/28 and
  48/54 at a 16px root). Spacing uses Tailwind's `0.25rem` steps, not
  `spacing.tokens.json`. Compare form groups with `nhsw-form-group-margin-*`
  (16/24px) and keep the multi-field layout and resizable navigation
  (208–400px open, 64px folded versus the dashboard's 322px).
- Compare `components/ui/button.tsx` with `_button-base.scss` and
  `components/actions/_button.scss`: 40/32px controls versus 44px minimum,
  8/6px default/small gaps versus 12px, inline header actions, local hover
  and pressed treatments (secondary hover `#f0f4f5` versus `#f2f2f2`, no
  primary active `#21355c`). Review local radius multiples, card and moved-item
  shadows, header hover, focus fills and rings, and navigation without visited
  colours separately from their source values.
- `components/ui/alert.tsx` uses compact page notices, 4px borders and
  12px/16px padding. Compare `components/callouts/_notification-banner.scss`
  (6px, header band, 16px content padding) and `_warning-callout.scss`
  (warning background `#fff9c4`, not the yellow tag's `#fff59d`).
  Include the dismissible phase banner and ADR-010's staff shell adaptations.

**Public site — STY-099.** Of the 15 `--color-*` entries in
`apps/public-site/src/index.css`, six match light JSON by value. Compare each
use, including Tailwind variants, before mapping:

| Local role and value                                                                     | 1.8.0 comparison                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heading` `#1b365d`, `action` `#005aa8`                                                  | Exact `nhswales-blue-text-colour` and `nhswales-link-colour`. Split heading-coloured fills, checkbox accents, borders and action hovers from text; primary button and blue page also equal `#1b365d`.                                         |
| `ink-900` `#212b32`, `surface` `#ffffff`, `surface-subtle` `#f0f4f5`, `border` `#d8dde0` | Exact `nhswales-primary-text-colour`, `nhswales-page-background-white`, `nhswales-page-background-grey`, `nhswales-grey-border-colour` respectively.                                                                                          |
| `yellow` `#f8ca4d`, `navy` `#1b294a`                                                     | Change focus to `nhswales-focus-colour` `#ffeb3b`; compare the 3px outline and navy halo on controls and whole cards with the editor treatment (`nhswales-focus-text-colour` `#212b32`). Keep a dark part. Pressed pill hover also uses navy. |
| `nhs-wales-blue` `#325083`, `dhcw-blue` `#12a3c9`                                        | Neither matches. Header, footer, language states and metadata share the former; the latter has no utility use in the app. Compare shell roles below.                                                                                          |
| `ink-300` `#9aa4b2`, `ink-500` `#5a6675`, `ink-700` `#3a4453`                            | Local connectors, icons, secondary text and search boundary. Compare `nhswales-secondary-text-colour` and `nhsw-colour-input-border` (both `#4c6272`), not a single grey substitution.                                                        |
| `surface-muted` `#e8edf3`, `border-strong` `#b6c0cd`                                     | Local tags, pills and tile states. Compare grey tag background `#dbe0e3`, decorative border versus required control boundary and resolved hover contrast.                                                                                     |

**Shell mismatch in 1.8.0.** `nhsw-colour-site-{header,footer}-background`
specify `#005eb8` and `#d8dde0`. `components/site/_header.scss` and
`_footer.scss` actually use page blue `#1b365d` and white. The editor uses
the navy header pattern. Show both references in STY-099; use specified roles
by default and justify any override. Do not recolour by literal search.

**Other public choices for STY-099:**

- Include white utilities and their opacity variants, black divider tint,
  shadows, card radius `0.5rem`, `index.html` theme colour and the six category
  looks plus neutral fallback in `src/lib/content.ts`. These icon colours have
  no category roles in JSON. Distinguish app-owned `DEFAULT_COLOUR` (`#325083`)
  from supplied family colours on cards, labels and roadmap introductions.
  The latter and the editor's roadmap swatch are data, not palette entries.
- Compare the longer Roboto Variable/system fallback stack with
  `nhsw-font-family-base`, medium/semibold with the available 400/700/800
  weights, and Tailwind `xs` through `4xl` with the responsive type roles.
  Landing and roadmap titles are 30/36 then 36/40 versus h1 32/38 then
  48/54; body starts at 16/24. Try compact metadata, tags, filters, cards
  and lists separately from headings and prose.
- Compare `80rem` content with `nhsw-page-width`/`-wide` (960/1200px),
  band insets 16/24 with `nhsw-container-margin-*` 16/40px and card gaps
  16/24 with `nhsw-gutter`/`-desktop` 16/20px. `--block-gap` 40/48 matches
  `nhsw-section-gap`/`-tablet` only numerically at the default root:
  `sm` is 40rem, DHCW tablet 40.0625em. Fixed header and filter offsets
  and short-screen behaviour remain local layout constraints.
