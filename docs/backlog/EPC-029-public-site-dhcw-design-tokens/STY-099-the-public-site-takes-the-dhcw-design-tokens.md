# STY-099: The public site takes the DHCW design tokens

- **Status**: Placeholder — recorded in the owner's STY-095 grilling (2026-11-23, D1);
  promoted once design input settles what the public sees
- **Type**: Refactor + Feature
- **Area**: Features/UI
- **Epic**: [EPC-029-public-site-dhcw-design-tokens](README.md)
- **Depends on**: STY-098, STY-199, STY-200, STY-201 (hard)
- **Binding ADRs**: ADR-005, ADR-010, ADR-016
- **Suggested model**: Opus — review deviations across both apps and a visible public change

## Summary

The public site draws its colours from one flat Tailwind theme of its own; the editor
draws them from the DHCW design system's primitives through semantic tokens, checked by
lint. Some values agree, others do not: the site's focus ring is yellow `#f8ca4d` with
navy, the editor's `#ffeb3b`. This story brings the site onto the shared DHCW roles,
including the editor's focus yellow. The same adoption PR reviews every deviation
in both apps against DHCW 1.8.0.

## Why this is a placeholder

The change is visible to the public, so its acceptance criteria wait for design input:
which deviations to retain, how the public focus indicator pairs the agreed
yellow with a contrasting dark part, and whether to share shell components.
Show the owner prototypes and before/after screenshots.

## Rough shape of the work

_Not acceptance criteria._

- The site's theme rebuilt on the design system's primitives and semantic tokens, with
  the editor's token lint, within the site's Lighthouse budgets.
- Adopt DHCW focus yellow on public cards and other keyboard targets. Compare
  the treatment on light surfaces and the navy header.
- **Open question**: whether the header, footer and language toggle become shared
  components. The editor's are shadcn and Base UI; the site's are plain React that work
  without JavaScript after prerender, within a 100 KB script budget. Sharing them needs
  these tokens first and a UI package, and the no-JavaScript and budget constraints may
  rule it out.

## Decisions

- **D1** (owner, 2026-11-23, STY-095 grilling round 5): record the token alignment as a
  placeholder in EPC-022, after the alignment sequence, with the shared header, footer
  and toggle an open question in it rather than a record of its own.
- **D2** (agent, 2026-12-16, [EPC-031](../EPC-031-design-system-alignment/README.md)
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
