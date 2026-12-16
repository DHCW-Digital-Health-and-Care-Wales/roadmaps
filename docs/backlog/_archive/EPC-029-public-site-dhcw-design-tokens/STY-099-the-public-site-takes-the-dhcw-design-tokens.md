# STY-099: The public site takes the DHCW design tokens

- **Status**: Done — shared public theme and cross-app adoption review
- **Type**: Refactor + Feature
- **Area**: Features/UI
- **Epic**: [EPC-029-public-site-dhcw-design-tokens](README.md)
- **Depends on**: STY-098, STY-199, STY-200, STY-201 (hard)
- **Binding ADRs**: ADR-005, ADR-010, ADR-016, ADR-022
- **Suggested model**: Opus — review deviations across both apps and a visible public change
- **Delivered**: _(PR link in merge history)_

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
**And** it meets [EPC-031's evidence requirements](../../EPC-031-design-system-alignment/README.md#evidence-for-each-surface),
including both editor themes and unchanged public Lighthouse budgets
**And** merge waits for the owner's approval of the finished visuals and exceptions.

## Decisions

- **D1** (owner, 2026-11-23, STY-095 grilling round 5): record the token alignment as a
  placeholder in EPC-022, after the alignment sequence, with the shared header, footer
  and toggle an open question in it rather than a record of its own.
- **D2** (agent, 2026-12-16, [EPC-031](../../EPC-031-design-system-alignment/README.md)
  planning): recommend STY-200's shared primitives pending STY-199 Q1. Option (b)
  keeps the manual port without waiting for STY-200.
  Keep the existing Tailwind theme as the consumer for this change so the owner can
  judge the design separately from STY-202's CSS migration. D1's choices stay open.
- **D3** (owner, 2026-12-16, [STY-199 D2–D4](../EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#decisions)):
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
- **D15** (owner, 2026-12-16, prototype review): distinguish what DHCW
  provides from a derivation or a deviation when presenting each choice.
  Explicitly document every non-exact choice for discussion with the design
  system team: add it to the system in future or accept it locally. Choosing
  a prototype does not settle that discussion or grant S4 approval.
- **D16** (owner, 2026-12-16, S1): “D6 - Compact”, D7 and D8 “as
  recommended”. Use compact repeated content, keep staff density and the
  proposed staff adaptations, and use fill plus rings on the public site.
  The owner queried the lighter preview header, not the focus treatment.
- **D17** (agent, 2026-12-16, S1): propose the actual 1.8.0 header component's
  navy `nhswales-page-background-blue` (`#1b365d`), as in the editor, rather
  than the preview's named `nhsw-colour-site-header-background` (`#005eb8`)
  or the old public blue (`#325083`). Review this role exception under S4.
- **D18** (owner, 2026-12-16, S4 review): the design system footer also
  has a white background. **Agent response:** match `_footer.scss`'s
  `nhswales-page-background-white` (`#ffffff`), not the named
  `nhsw-colour-site-footer-background` (`#d8dde0`). Use the standard link
  and secondary text roles; keep a navy backing just for the white mark.
  D17 and D18 are component matches but exceptions to the named roles.
  Ask DHCW which references should converge; neither is final approval.
- **D19** (owner, 2026-12-16, S4 review): use the design system's grey
  main background. Remove the footer logo, add “© Digital Health and Care
  Wales” and keep the remaining text and links. This supersedes the logo
  backing in D18. `layouts/_main-wrapper.scss` uses the grey page role
  (`#f0f4f5`); `components/footer/macro.njk` uses links, optional licence,
  then copyright. Retain the Welsh page's bilingual organisation name.

### Prototype comparison for D6–D8

The reference is `dhcw-design-system@1.8.0`, paths under `src/`. A **match**
uses the published treatment for its intended role. A **derivation** adapts
it to a different use. A **deviation** replaces a specified treatment.
“DHCW scale” in the prototypes refers to type, not entire components.
D16 selects the treatments; S4 still requires approval of the finished result.

- **D6 — public reading.** Both proposals match the responsive body and
  heading scale (`foundations/_typography.scss`). For repeated content,
  compact derives 16/24 text and 16px padding from the preview card; applying
  those to lists and filters is local. The responsive option uses 16/24 then
  19/28 text and 24px padding. Neither reproduces the ordinary clickable
  card's 32px padding and 19/28 description (`components/cards/_card.scss`).
  Tags at 14/20 or 16/24 differ from the 14px, 1.2 line-height tag
  (`components/content/_tag.scss`). At 375px the sample Welsh product name
  wraps to four lines in compact and five in responsive.
- **D7 — staff editing.** The responsive option matches the body and main
  heading scale and uses DHCW's default/small button minimum heights (44/36px)
  and padding (`foundations/_button-base.scss`, `components/actions/_button.scss`).
  Staff density derives desktop type from the smaller scale (16/24 body,
  32px main heading); fixed 40/32px buttons deviate. In the 1280 × 900 Welsh
  form, the fields need 224px of scrolling at staff density versus 398px at
  the responsive scale. Multi-field editing, resizable navigation, page
  notices and banner dismissal remain separate S4 review items.
- **D8 — keyboard focus.** Fill and rings matches the visual treatment for
  ordinary links, buttons and text fields (`components/actions/_link.scss`,
  `foundations/_button-base.scss`, `foundations/_input-base.scss`). Rings
  throughout deviates for links and buttons. Both derive a whole-card
  indicator from the two-colour ring: S2 requires the full target, whereas
  DHCW highlights and underlines the title link (`components/cards/_card.scss`).

## Delivery

### Departures

None from D16–D19. The owner reserved full E2E suites for CI. D16 is a
prototype choice, not approval of the finished screens. The adoption PR
requires the owner's separate S4 approval, including retained differences.

### Contract for dependents

STY-230 measures the adopted Tailwind site. STY-202 extends the checks
to CSS Modules without weakening utility checks. Keep the separate shells,
prerendered links and the editor's two themes. No change to published data,
storage, analytics or the shared token source. ADR-010's compact staff rules
stand. Use the [exception register](#exception-register) on the next
ADR-022 comparison, alongside the resolved values in
[`approved.json`](../../../../packages/design-tokens/approved.json).

### Scenario evidence

- **S1:** interactive fixture prototypes and same-data pairs at 1280 × 900
  and 375 × 812 in both languages, including both editor themes. See the
  [measurements](#prototype-comparison-for-d6d8) and D16.
- **S2:** public `e2e/site.spec.ts` covers no-script navigation, enhanced
  filters, keyboard focus through the menu, language links, field, card and
  list disclosure, axe, and the short header. `structure.spec.ts` shows
  only the removed footer image and copyright change. With reduced motion,
  the long Welsh fixture reflowed at 320 × 256 (1280 × 1024 at 400%),
  640, 1024 and 1280px. A capture exposed `--spacing-block` generating an
  unintended 40px `inline-size` on `inline-block`: renaming the spacing
  role restored a short Welsh tag from three lines to one at 375px.
- **S3:** `scripts/design-token-lint.test.ts` exercises forbidden palette,
  opacity, focus, inline and indirect class uses alongside allowed roles
  and decorative data. The shared selector rejects an unread name in the
  test's nested conditional, which the public selector missed. The shared
  literal check failed on all six public category colours before they moved
  to `:root` primitives. Public `scripts/contrast.test.ts` resolves both sizes,
  checking text at 4.5:1 and controls, focus and icons at 3:1; editor
  `src/styles/contrast.test.ts` uses the same calculation in both themes.
  The package tests detect drift even if a changed colour still passes.
  `scripts/ci/deploy-install-check.sh` exposed the contrast test pulling
  PostCSS into the app type-check. Keeping the test with the Node scripts
  lets the filtered deploy build use the shared CSS without its test tools.
- **S4:** the PR pairs the same public and staff fixtures before and after.
  Lighthouse on the English landing page and Welsh product page peaked at
  98,623 script, 10,239 stylesheet and 181,874 total bytes (limits 100,000,
  30,000 and 250,000). Compared with about 98.7 KB script, 8.4 KB CSS
  and 178 KB total on the original landing page, script is slightly smaller;
  shared properties, responsive roles and focus rules add about 1.8 KB CSS
  and take the landing page to 179,817 bytes. No budget was raised.

### Exception register

Baseline `2ef299af`, npm `dhcw-design-system@1.8.0`. The
[source comparison](../EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#source-comparison)
identifies the upstream files, old aliases and unchanged component copies.
Values below are CSS pixels at a 16px root. **Every derivation and deviation
is pending discussion with the design-system team**: decide whether to
offer the pattern in DHCW or accept it locally. Neither outcome is implied
by the owner's approval of this release.

#### Public site

- **Shell — component matches, named-role deviations.** D17–D19 replace
  `#325083` on both bars with navy `#1b365d` above and white below,
  not the named blue/grey pair. The browser theme colour follows the
  header. The grey `#f0f4f5` intro now extends through discovery, roadmap,
  list, information and missing-page content; cards and controls stay
  white. Footer links, licence and credit move from white/80% white at 14px
  to link blue and secondary grey at 16/24. Copyright replaces the repeated
  logo and plain credit. **Derivations:** bilingual Welsh credit and wrapping
  link row, 32/80px vertical padding rather than 30px to clear Back to top.
  Keep the fixed 72/88px header, 40px mobile filter strip, compact menu
  and direct language links so the filter stays visible and language works
  without script. The header scrolls away at heights ≤30em.
- **Reading — matches.** H1s move from 30/36 (36/40 on wider landing and
  product pages) to 32/38 then 48/54, section titles from 24/32 to
  27/33 then 36/42, and introductions, explanations and information
  paragraphs from 16–18px to 16/24 then 19/28. Heading, link and body
  remain `#1b365d`, `#005aa8` and `#212b32`. Both apps prepend self-hosted
  Roboto Variable to DHCW's Roboto/Arial/sans-serif (**derivation** for
  consistent glyphs; public drops the system fallbacks). Public labels,
  counts, metadata and navigation retain 500/600 alongside 400/700
  (**deviation** from 400/700/800 to distinguish labels from headings).
- **Density — derivations.** D6 uses the smaller type and preview inset
  on tiles, products, horizon and section cards, list rows, details and
  filters. Item titles (previously 16–20px) and at-a-glance counts
  (previously 30px) use 19/27 to keep repeated content compact. Body
  uses 16/24; metadata, hints, phase labels and pills use 14/20 rather
  than 12–14px. Product padding falls from 24 to 16px. Both landing
  empty states keep 20px to set a single message apart from the grid.
  **Deviations:** tag leading is 20px rather than 1.2. The list phase
  changes from a navy outline to a filled blue tag, distinct from grey
  topics. Retain dotted card topics, rounded organisation toggles and
  the persistent public phase badge to distinguish topics, status and
  actions. See D6's long-name comparison.
- **Layout — matches** for page inset (16/24 → 16/40), section spacing
  (32/40 → 40/48) and 16/24 rhythm. **Deviations:** Tailwind `sm` at
  40rem rather than 40.0625em, 80rem content rather than 960/1200px,
  16px card gaps rather than the old 16/24 or DHCW 16/20. Keep three
  readable columns, stacked horizon bars and local control/anchor offsets.
  Allow long unbroken text to wrap anywhere across the page to avoid
  horizontal scrolling. Keep the native organisation select: on phones
  its closed value can still clip long names in both languages, but the
  filter summary shows the short name and the options retain full names.
  **Derivations:** keep 8px card corners, pill shapes and light elevation
  (card `xs`, hover/header `md`, floating link `lg`) instead of a universal
  clickable-card bar; hover and section boundaries remain distinct.
- **Colour matches.** Secondary copy, connectors, icons, field and pill
  edges move from `#3a4453`, `#5a6675`, `#9aa4b2` or `#b6c0cd` to
  `#4c6272`. `#d8dde0` is decorative only. Grey and blue tags use
  `#354550` on `#dbe0e3` and `#004281` on `#ccdff1` instead of local
  tints. Remove unused cyan, translucent inverse and black divider tints.
  **Derivations:** primary navy and hover `#32598a` for pressed pills,
  checkbox accent, Back to top, horizon and phase fills; blue tag pair
  for included national work. Navigation uses inverse/white hover or
  blue hover rather than opacity. Links vary underline rather than
  visited colour so repeated navigation doesn't suggest completion.
- **Local identities — derivation, no category roles.** Preserve health,
  community, tests, urgent, hospital and data icon backgrounds `#0b7a5a`,
  `#325083`, `#0e7189`, `#b3261e`, `#6b3fa0`, `#7a4a00`; other categories
  take secondary grey. Keep `DEFAULT_COLOUR` `#325083` for missing family
  data. Product bands, family swatches and intro rules, like the staff
  swatch, reflect decorative roadmap data, never a text colour.
- **Focus — matches** D8 for links, buttons and fields, replacing the
  `#f8ca4d`/`#1b294a` halo with `#ffeb3b` and `#212b32`. **Derivations:**
  summaries use the 2px button bar; inset the active language link's
  4px bar against white. Square the focus fill on pills, Back to top and
  language links to meet the straight bar, unlike DHCW's 4px button
  corners. Keep an outer 3px yellow/2px dark ring around the full linked
  tile, product or at-a-glance count, reversed logo and native checkbox:
  a title-only fill misses the target or obscures its contents.

#### Editor — retained in light and dark

- **Matches:** STY-201's shared light roles and five checked Sass copies
  are unchanged. **Derivations:** apply dashboard active/divider to the
  navigation, date-picker shadow to popups, timeout backdrop to dialogs
  and 4px button radius in 0.6–2.6 multiples to the component family.
  Retain clickable-card bars and local moved-item marks (6px card/4px
  row inset with 2px outline) to locate the result of a move.
- **Density — derivation and button deviation:** D7 retains mobile h1–h5,
  16/24 body, 14/20 small text and 4px spacing steps, not a universal
  16/24px form-group gap. Related fields stay together; the Welsh form
  saves 174px of scrolling. Default/small buttons retain 40/32px with
  8/6px gaps rather than 44/36px and 12px. Keep inline, joined, wrapping
  and icon actions for narrow toolbars. **Deviation:** retain the invitation
  monospace stack without Menlo, Segoe UI Mono or Liberation Mono to
  preserve the width of codes.
- **States — derivations:** retain header hover `#32598a`, local secondary
  hover (light `#dbe0e3` rather than `#f2f2f2`), 1px press without the
  primary `#21355c` pressed fill, separate toggle shading and subtle,
  ghost, navigation and header buttons. These distinguish actions without
  masking keyboard focus. Links/menus use 4/2px focus bars; fields, cards
  and focusable notices use the ring so text remains visible. In-app
  navigation omits visited colour as on the public site.
- **Shell and feedback — deviations:** navy header rather than a separate
  white top bar, remembered language menu, 208–400px navigation (256px
  initial, 64px folded) or drawer rather than fixed 322px: make room for
  names and editing. Retain dismissible phase information for repeat users,
  persistent page notices rather than toasts and compact alerts (4px edge,
  12/16px padding, no header band versus 6px and 16px content); warning
  uses tag `#fff59d` rather than callout `#fff9c4`. Keeps recovery visible
  beside the work.
- **Dark — local derivation throughout.** Keep navy page, `#13233c`
  cards/popups, `#8ab8e6` links, pink hover, `#f0857a` destructive text,
  reversed status pairs, swapped button blues, light edges and inherited
  header, sidebar and focus. The placeholder's `#17232d`, `#8cc2ff` and
  `#b8261b` delete fill are not a tested equivalent. Preserve measured
  text, boundary and focus contrast rather than substituting that palette.
