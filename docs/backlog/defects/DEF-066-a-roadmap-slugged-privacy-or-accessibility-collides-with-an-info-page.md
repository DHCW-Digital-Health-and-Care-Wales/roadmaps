# DEF-066: A roadmap slugged privacy or accessibility collides with an info page

- **Status**: Needs triage — found by the STY-158 delivery's security review
- **Severity**: Low — no roadmap has either slug; one that did would publish two pages
  at one address, and which survives is untested
- **Area**: Public site
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-016
- **Suggested model**: Sonnet — one snapshot rule and its test
- **Delivered**: _(PR link in merge history)_

## Summary

The prerender writes each info page and each roadmap to `<lang>/<id or slug>/index.html`.
The info pages are `accessibility` and `privacy`, and nothing stops a roadmap's slug
being either: the snapshot's schema checks only the slug's form, and the editor and the
sheet's sync derive slugs from names. Such a roadmap and the info page would write the
same file, and one of them would be lost from the site. Present before STY-158, from the
sheet as from the API.

## Reproduce

At commit `23eebbc1` on `feat/sty-158-optional-api-data-source-public-site`, read
`apps/public-site/src/entry-server.tsx` (the pages list near line 150: info pages from
`INFO_PAGE_IDS`, then roadmaps by slug) and `INFO_PAGE_IDS` in
`apps/public-site/src/lib/router.ts`; `apps/public-site/scripts/roadmap-schema.ts` admits
the slug `privacy`. Not run: which page wins.

**Expected**: a snapshot holding a roadmap slugged `privacy` or `accessibility` is refused
(or such a slug cannot be made).
**Actual**: it is admitted.

## Cause

Verified at `23eebbc1`: `SLUG` in `roadmap-schema.ts` is a form check alone, and no
reserved-slug list exists in the public site or the API (`rg -n "reserved" apps` finds
only retired names and slugs kept reserved).

## Acceptance criteria

### S1: A roadmap cannot take an info page's address

**Given** a snapshot with a roadmap slugged `privacy` or `accessibility`
**When** the sync validates it
**Then** it fails closed, naming the slug, and writes nothing

## Open questions _(while Needs grilling)_

- Whether the API and the editor should reserve the slugs too, so the Product Lead learns
  at publish time rather than at the next deploy.

## Decisions
