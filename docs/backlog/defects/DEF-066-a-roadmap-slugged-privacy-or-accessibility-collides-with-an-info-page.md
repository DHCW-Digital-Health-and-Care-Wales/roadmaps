# DEF-066: A roadmap slugged privacy or accessibility collides with an info page

- **Status**: Needs triage — found by the STY-158 delivery's security review
- **Severity**: Low — no roadmap has either slug; one that did would lose its own page
  and give the privacy or accessibility page its title, with the build passing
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
same file: the roadmap's page is lost, and the info page takes its title. Present before
STY-158, from the sheet as from the API.

## Reproduce

At commit `60940b9f` on the default branch, in `apps/public-site` (a copy installed with
`pnpm install --filter @roadmaps/public-site`):

1. Copy `e2e/fixtures/roadmaps.json`, setting its first roadmap's `slug` to `privacy`.
2. Run `ROADMAPS_DATA=<the copy> pnpm build`.
3. Open `dist/en/privacy/index.html` and `dist/cy/privacy/index.html`.

**Expected**: the build fails closed, naming the slug, and writes nothing.
**Actual**: the build passes. Each page's `<h1>` is the privacy note's ("Privacy",
"Preifatrwydd") while its `<title>` is the roadmap's ("Single Record: Product A roadmap –
DHCW roadmaps"), so the roadmap's page is gone and the privacy page carries its title and
description; `dist/privacy/roadmap.json` is the roadmap's.

## Cause

Verified at `60940b9f`: `SLUG` in `roadmap-schema.ts` is a form check alone, and no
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
