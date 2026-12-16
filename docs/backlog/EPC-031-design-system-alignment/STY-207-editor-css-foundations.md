# STY-207: Protect editor styles and move buttons to CSS Modules

- **Status**: Needs grilling — requires a proceed decision in STY-206
- **Type**: Refactor
- **Area**: Features/UI + Infrastructure
- **Epic**: [EPC-031-design-system-alignment](README.md)
- **Depends on**: STY-206 (hard)
- **Binding ADRs**: ADR-005, ADR-010
- **Suggested model**: Opus — first mixed cascade and replacement design checks

## Summary

Start with a control used across the editor. A Product Lead can still see which
button has keyboard focus, including when it is already selected. Give later
stories a checked way to write styles without Tailwind.

## Acceptance criteria

### S1: The two systems can share a page

**Given** a recorded proceed decision and a form using old and converted controls
**When** the editor loads with a saved theme
**Then** document defaults, typography, focus and motion rules have explicit
cascade precedence, styles reach portals and no wrong-theme flash appears
**And** existing utilities still work without overriding the converted button's states.

### S2: A button is still a button in every state

**Given** the existing button variants, sizes, joined controls and link renderings
**When** a user hovers, presses or focuses them, including a selected toggle
**Then** the correct focus treatment wins, icons and wrapping labels fit at phone
width and both disabled and focusable-but-unavailable variants retain their behaviour
**And** callers use the same props, without knowing the module's class names.

### S3: Off-token styling fails in the new path

**Given** a direct primitive, literal design value, ad hoc focus style or caller
restyling a shared control
**When** the editor runs its design checks
**Then** they reject the violation in module CSS as well as existing code
**And** legitimate layout, semantic values and the roadmap data-colour exception
pass. Cover repository-owned rules and their wiring with positive and negative cases.

### S4: The first module cannot open an unchecked styling path

**Given** the current single-stylesheet test and STY-206's check inventory
**When** the first module is admitted
**Then** replace the single-file assertion with checks that read every stylesheet,
keep theme definitions central and reject unrecognised styling paths. Exercise
unknown tokens, arbitrary type, radius and shadow values, unreviewed colour
tints, component-level dark overrides, inline design properties and literal SVG
colours at the applicable CSS or JSX boundary.
**And** keep the locked theme and class-merging checks for remaining utilities.
If equivalent enforcement is missing, stop before converting more components.

## Open questions

- [STY-206 Q1](STY-206-decide-on-editor-migration.md#open-questions) — only
  (a) authorises the mixed styling period.
