# DEF-065: Organisation codes the API admits can fail the public site's sync

- **Status**: Needs triage — found by the STY-158 delivery's security review
- **Severity**: Low today, higher once codes can be written — two codes the API holds as
  different, such as `P&I` and `PI`, fail every API sync of the tenant, take-downs
  included; no route writes an organisation yet, so only a seed or the database can
  make them
- **Area**: API, public site
- **Epic**: standalone
- **Depends on**: none
- **Binding ADRs**: ADR-015, ADR-017
- **Suggested model**: Sonnet — one uniqueness rule and its tests, once the owner picks
  which side changes
- **Delivered**: _(PR link in merge history)_

## Summary

The API holds an organisation's code unique within its tenant by `lower(btrim(code))`.
The public site's filter folds a code to lower-case letters and digits alone
(`organisationId()`), and its snapshot refuses two codes that fold to the same filter id,
so it can tell every organisation apart in a filter URL. `P&I` and `PI`, or `Cav-UHB` and
`CAVUHB`, are two organisations to the API and one to the site. Once both are named by
published roadmaps, every `ROADMAPS_SOURCE=api` sync fails closed and the deployed site
stops updating, withdrawn content included, until one code changes.

## Reproduce

At commit `23eebbc1` on `feat/sty-158-optional-api-data-source-public-site`:

1. In `apps/public-site`, run `scripts/roadmap-schema.test.ts`: its case "two roadmaps
   whose organisation codes make the same filter id" refuses `CAVUHB` beside `cav uhb`.
2. `apps/api/src/roadmaps_api/models.py`, `Organisation.__table_args__`: the index
   `uq_organisations_tenant_id_code_key` is on `lower(btrim(code))`, so `CAVUHB` and
   `Cav-UHB` are both admitted.

**Expected**: a code the API admits is one the public site can publish.
**Actual**: the two rules differ, and the site's is the stricter.

## Cause

Verified at `23eebbc1`: the API's index (above) and `organisationId()` in
`apps/public-site/src/lib/organisations.ts`, held by `sameFilterId()` in
`apps/public-site/scripts/roadmap-schema.ts`. `apps/api/src/roadmaps_api/routes/lists.py`
has only `GET` routes for organisations, so nothing writes one outside the seed.

## Acceptance criteria

### S1: The API refuses a code the public site could not tell apart

**Given** a tenant with an organisation coded `PI`
**When** another organisation coded `P&I` is written for that tenant
**Then** the write is refused, and the public site's sync never meets the pair

## Open questions _(while Needs grilling)_

- Which side changes: the API's uniqueness key folded as the site folds, or the site's
  filter id made from something the API holds unique. Settle it before an organisation
  write route lands.

## Decisions
