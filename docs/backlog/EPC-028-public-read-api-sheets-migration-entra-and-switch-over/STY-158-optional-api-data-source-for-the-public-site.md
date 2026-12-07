# STY-158: Optional build-time API data source for the public site alongside Google Sheets

- **Status**: Placeholder — awaits grilling after `STY-157`'s public read API contract is
  settled
- **Type**: Feature + Refactor + Docs
- **Area**: Infrastructure + Features/UI + CI/CD + E2E + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  [STY-157](STY-157-unauthenticated-public-read-api-for-published-roadmaps.md) (hard)
- **Binding ADRs**: ADR-007 §Supply chain, ADR-008, ADR-015 §Publication, Options 4 & 5 &
  §STY-135 to STY-138 amendments; ADR-016 §The public site; ADR-017 §The public read
- **Suggested model**: Opus — public-site data contract migration (independent bilingual
  outlines), untrusted-response validation, optional build-time sync switch and CI
  full-stack proof

## Summary

Adds an optional build-time sync from the public read API (`STY-157`) alongside the
existing Google Sheets sync in the public site, keeping Google Sheets as the default for
the live GitHub Pages deployment while we validate the API data source end to end. Adopts
the API's roadmap shape now — including independent per-language details outlines — with
Google Sheets kept as a removable adapter so decommissioning Google Sheets at production
cut-over is a clean deletion. Preserves static prerendering, no-JavaScript rendering,
accessibility, SEO and the script size budget. May split at grilling.

## Why this is a placeholder

Several choices depend on `STY-157`'s API contract and need grilling before scenarios are
written:

1. **Build-time source selector and fetch safety rules**: exact environment variables and
   defaults (for example `ROADMAPS_SOURCE=sheets|api`, defaulting to `sheets`, plus an
   exact pinned API origin and tenant slug); failing the build closed on an unknown
   selector or missing config with no silent fallback to Google Sheets or a stale snapshot;
   HTTPS-only enforcement with an explicit loopback exception for local/CI runs and
   redirect refusal so the final URL stays pinned; response size and timeout bounds; zero
   credentials sent; validating every API response through `validateSnapshot` as untrusted
   network input; and governance over who can switch the live deploy's source in the
   `product-roadmaps` deploy repository.
2. **Target roadmap model and clean Sheets-deletion seam**: adopting the API's canonical
   roadmap shape inside `apps/public-site` now — including migrating `DetailLine[]` and
   `DetailList` from line-by-line paired items to independent per-language `{ en, cy }`
   outlines with whole-outline fallback (`ADR-015` §STY-135 to STY-138 amendments) and
   consuming `@roadmaps/api-types` where appropriate — while adapting the Sheets parser to
   that shape so later Sheets removal only deletes the Sheets adapter and switch.
3. **Multi-tenant addressing vs single-tenant MVP**: how `ADR-015` Option 5 ("one public
   site, each tenant under its own address") maps to the MVP — whether MVP keeps
   `/product-roadmaps/` for DHCW alone or introduces tenant-scoped paths now — and how OGL
   v3.0 attribution appears on the public site (`ADR-017` §The public read).
4. **CI and change-classification wiring**: updating `scripts/ci/classify-changes.sh` so
   `packages/api-types` changes trigger the `site` job (`EPC-028` Design item 1), and
   proving the API-synced build in CI against a locally run seeded public-mode API (unit,
   prerender, Playwright E2E, axe and Lighthouse) without granting CI IAP access to hosted
   `dev`.
5. **Publish freshness, unpublish/redaction take-down latency and production static
   hosting**: under build-time sync (D1), an unpublish, redaction or list rename stays as
   built on the static site until the next rebuild (plus any `STY-157` `Cache-Control`
   `max-age`). Grilling needs to decide whether MVP keeps the current nightly/manual build
   cadence (recording the take-down latency as an accepted residual risk and amending
   `ADR-015` Option 2's "at once" wording where it covers the static site) or adds a
   rebuild trigger, how that resolves
   [DEF-058](../defects/DEF-058-api-mode-says-the-public-site-shows-a-publish-after-its-next-nightly-update.md),
   and whether production static output stays on GitHub Pages or moves behind `STY-120`'s
   public host and CDN.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once the questions above settle:_

- Refactor `apps/public-site`'s internal roadmap/details model (and `DetailList` + ARIA
  snapshots + unit tests) to match the API's canonical shape, including independent
  `{ en, cy }` outlines with whole-outline fallback; update the Google Sheets parser to
  produce the same shape without changing Sheets-mode behaviour on GitHub Pages.
- Add a build-time API sync loader beside `apps/public-site/scripts/sync-roadmaps.ts`,
  chosen by an explicit build-time option (defaulting to Google Sheets), enforcing the
  fetch safety bounds and validating API responses through `validateSnapshot` into
  `.data/roadmaps.json` before `vite build` and `prerender.ts`.
- Keep all static prerendering, no-JS HTML, Lighthouse SEO (`minScore: 1`) and 100 KB
  script budget intact, with zero data-source branching compiled into the client bundle.
- Wire `scripts/ci/classify-changes.sh` (`packages/api-types` → `site`) and a CI job/check
  that starts the seeded API in `ROADMAPS_SERVE_MODE=public` locally, runs the API-mode
  public-site sync and build, and verifies the resulting site end to end.

## Decisions

- **D1** (owner, 2026-12-07, skeleton planning Q1 & Q3 → 3c): API mode uses build-time sync
  into `.data/roadmaps.json` and static prerendering alongside Google Sheets (Sheets
  remains the default until cut-over), over runtime browser fetch or per-request SSR,
  preserving no-JS prerendering, SEO, the 100 KB script budget and a clean Sheets-code
  deletion path for the production MVP.
