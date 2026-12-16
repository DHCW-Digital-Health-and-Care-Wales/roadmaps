# STY-099: The public site takes the DHCW design tokens

- **Status**: Proposed — after STY-201, pause for owner approval of the prototypes before full adoption
- **Type**: Refactor + Feature
- **Area**: Features/UI
- **Epic**: [EPC-029-public-site-dhcw-design-tokens](README.md)
- **Depends on**: STY-098, STY-199, STY-200, STY-201 (hard)
- **Binding ADRs**: ADR-005, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — review deviations across both apps and a visible public change

## Summary

Public readers get DHCW colours, type and spacing, including the same focus
yellow as staff. Both apps keep Tailwind and their own headers, footers and
language controls. The owner first tries the alternatives for reading, editing
and keyboard focus, then reviews the finished changes and every exception
across both apps in one adoption PR. The approved site is the baseline for
STY-202, not a decision to migrate the editor.

## Acceptance criteria

### S1: Compare the alternatives before adoption (owner, Q1–Q3, Q6, Q8–Q10, Q12–Q14, Q17)

**Given** STY-201's unchanged editor and the generated DHCW 1.8.0 roles
**When** the owner tries interactive English and Welsh prototypes on desktop and phone
**Then** they can compare public reading density, keyboard focus and a busy
editor form against the current screens using the same data and paired screenshots
**And** full adoption waits for their explicit choices on the alternatives in D6–D8.

### S2: Readers can navigate and read in either language (owner, Q4, Q6–Q7, Q9)

**Given** the approved public treatments on the shared roles
**When** readers follow prerendered links without JavaScript or use enhanced
controls with it, including on short screens and with long Welsh names
**Then** language links and navigation still work, text reflows at 320 CSS px
and 400% zoom, and keyboard focus stays visible clear of the header
**And** the chosen indicator combines `#ffeb3b` with a contrasting dark part
on light surfaces and in the header, including whole-card focus for linked cards.

### S3: Catch public design regressions on Tailwind (owner, Q5, Q16)

**Given** the public theme and approved focus treatments
**When** a change bypasses the semantic palette, overrides focus locally or
breaks contrast
**Then** automated checks reject it, testing resolved colours for text (4.5:1),
required control boundaries and focus (3:1), including changed fills and the header
**And** keyboard and axe checks complement the colour calculations.

### S4: Approve the baseline for both apps (owner, Q7–Q8, Q10–Q11, Q15, Q17)

**Given** the prototype decisions and every difference from DHCW 1.8.0
**When** the owner reviews the single adoption PR
**Then** it shows affected uses, before/after values and paired screenshots
for both apps, with adoption or a reason to retain each deviation
**And** it meets [EPC-031's evidence requirements](../EPC-031-design-system-alignment/README.md#evidence-for-each-surface),
including both editor themes and unchanged public Lighthouse budgets
**And** merge waits for the owner's approval of the finished visuals and exceptions.

## Decisions

- **D1** (owner, 2026-11-23, STY-095 grilling round 5): record the token alignment as a
  placeholder in EPC-022, after the alignment sequence, with the shared header, footer
  and toggle an open question in it rather than a record of its own.
- **D2** (agent, 2026-12-16, [EPC-031](../EPC-031-design-system-alignment/README.md)
  planning): recommend STY-200's shared primitives pending STY-199 Q1. Option (b)
  keeps the manual port without waiting for STY-200.
  Keep the existing Tailwind theme as the consumer for this change so the owner can
  judge the design separately from STY-202's CSS migration. D1's choices stay open.
- **D3** (owner, 2026-12-16, [STY-199 D2–D4](../_archive/EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#decisions)):
  replaces D2's conditional source. Use shared DHCW colour, typography and
  spacing roles by default, including `nhswales-focus-colour` (`#ffeb3b`).
  Sharing these roles does not decide D1's component question.
- **D4** (owner, 2026-12-16, STY-199 D5–D7): after STY-201, make this the
  first adoption PR. Compare all deviations in both apps against 1.8.0 with
  before/after evidence. Adopt each difference or justify its retention for
  owner approval, including editor-specific adaptations. Keep Tailwind.
- **D5** (agent, 2026-12-16, review): apply STY-200 D3 to the public site's
  shared and local roles so a later pin change alone cannot alter the
  approved design.
- **D6** (owner, 2026-12-16, rounds 1–2 Q1a, Q6a–Q7a): adopt corresponding
  DHCW colours by default. Use responsive type and spacing for headings,
  introductions and explanatory text. Compare the standard scale with compact
  alternatives for cards, lists, tags, other metadata and filters.
- **D7** (owner, 2026-12-16, rounds 1–2 Q2a, Q8a): compare the editor's 16/24
  body, 32px headings and 40/32px controls with DHCW's scale on one busy form.
  Start by proposing to retain staff density, multi-field forms, resizable
  navigation, page notices and the dismissible phase banner. None is pre-approved.
- **D8** (owner, 2026-12-16, rounds 1–2 Q3a, Q9a): compare the public ring
  updated to D3's yellow with the preferred editor convention: yellow fill,
  dark text and bottom bar for links and buttons, two-colour rings for fields
  and cards. Try both on light surfaces and the blue header before deciding.
- **D9** (owner, 2026-12-16, round 1 Q4a): settle D1 by sharing tokens only.
  Keep each app's header, footer and language control separate: direct public
  links work without JavaScript; staff keep their remembered menu choice.
- **D10** (owner, 2026-12-16, rounds 1 and 3 Q5a, Q16a): enforce S3 here.
  STY-202 extends the checks to CSS Modules while retaining utility coverage.
- **D11** (owner, 2026-12-16, rounds 2–3 Q10a, Q12a–Q14a, Q17a): keep both
  approvals in this story. Prototype only after STY-201. Include the landing
  page with long Welsh product names, a roadmap in card and list views, an
  information page, the header, filters and footer, and D7's staff form.
- **D12** (owner, 2026-12-16, rounds 2–3 Q11a, Q15): group identical cases
  under one justification, accounting for every use. Explain the trade-offs;
  the owner reserves the right to decide which deviations to retain, without
  a fixed list of acceptable reasons.
- **D13** (agent, 2026-12-16, review): if an approved choice changes a
  binding rule such as ADR-010's compact type scale, update the affected
  ADR in the S4 adoption PR so later migrations follow the approved design.
- **D14** (owner, 2026-12-16, EPC-031 sizing): after both approvals,
  STY-230 measures the approved site and proves D10's module checks on
  fixtures. STY-202 still applies them to the first converted surface.
  Neither step moves the Tailwind checks or approvals out of this story.
