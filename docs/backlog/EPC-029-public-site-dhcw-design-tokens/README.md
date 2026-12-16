# EPC-029: Public site DHCW design tokens — aligning the public site with the design system

- **Status**: Active — prototype and adoption reviews agreed
- **Progress**: 0 of 1 terminal; next selectable: none — STY-099 waits for STY-199–STY-201
- **Binding ADRs**: ADR-005, ADR-010, ADR-016

## Summary

[EPC-022](../_archive/EPC-022-monorepo-and-backend-foundation/README.md) brought the
public site (`apps/public-site`) into the monorepo and aligned its code conventions,
typed catalogues, dependencies and font with the editor. One visual task remained as a
placeholder: moving the public site from its own flat Tailwind theme onto the DHCW design
system's primitive and semantic tokens, which changes what the public sees.
[STY-099](STY-099-the-public-site-takes-the-dhcw-design-tokens.md) now also
reviews editor deviations in the same adoption PR, independently of the backend API epics.

## Owner decisions waiting

- [STY-099](STY-099-the-public-site-takes-the-dhcw-design-tokens.md#acceptance-criteria) — after STY-201, choose density and focus treatments from prototypes, then approve the finished visuals and exceptions across both apps.

## Findings

Carried from EPC-022 (STY-095 grilling, 2026-11-23):

- The public site draws colours from its own flat theme in `apps/public-site/src/index.css`
  rather than semantic DHCW tokens checked by lint.
- The public site works without JavaScript after prerender and has about 1.5 KB to spare
  against its 100 KB script budget (`apps/public-site/lighthouserc.json`), so any shared
  UI package or dependency change must run `pnpm site:lighthouse`.

## Design

1. Apply [STY-199's shared roles](../EPC-031-design-system-alignment/STY-199-agree-the-token-source.md#decisions)
   by default, including focus yellow `#ffeb3b`. Keep Tailwind and separate
   headers, footers and language controls. Review interactive prototypes before
   adopting the design in one PR for both apps.
2. **Unchanged:** the public site stays functional without JavaScript after prerender and
   within its Lighthouse budgets.

## Shared assumptions and contracts

See [delivery-notes.md](delivery-notes.md) for the public-site owner-screenshot gate and
Lighthouse script budget carried from EPC-022.

## Stories

| ID      | Story                                                                                            | Area        | Depends on                         | State |
| ------- | ------------------------------------------------------------------------------------------------ | ----------- | ---------------------------------- | ----- |
| STY-099 | [The site takes the DHCW design tokens](STY-099-the-public-site-takes-the-dhcw-design-tokens.md) | Features/UI | STY-098, STY-199, STY-200, STY-201 |       |

## Sequencing

Independent of EPC-023–EPC-028. STY-098 is Done. STY-199 records the source,
STY-200 generates shared CSS and STY-201 switches the editor without visual
changes. STY-099 then sets the approved baseline for the
[EPC-031 public migration](../EPC-031-design-system-alignment/README.md#sequencing).

## Out of scope

- Backend API integration for the public site:
  [EPC-028](../EPC-028-public-read-api-sheets-migration-entra-and-switch-over/README.md).

## Defects

None.

## Related

- [ADR-005](../../adr/ADR-005-ui-stack-shadcn-base-ui-tailwind-v4.md),
  [ADR-010](../../adr/ADR-010-align-the-ui-with-the-dhcw-design-system.md),
  [ADR-016](../../adr/ADR-016-one-pnpm-workspace-for-the-editor-public-site-and-api.md)
- [EPC-022](../_archive/EPC-022-monorepo-and-backend-foundation/README.md)
