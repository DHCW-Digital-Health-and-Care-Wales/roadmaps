# STY-194: Scratch expiry scheduled job (30 days) and 23-day editor warning

- **Status**: Placeholder — follow-on scratch retention lifecycle after live server
  scratch ships (`STY-183`, `STY-186`; owner, 2026-12-12)
- **Type**: Feature
- **Area**: API + Features/UI + CI/CD + i18n (en + cy)
- **Epic**: [EPC-026-roadmaps-lists-and-versioned-api](README.md)
- **Depends on**: STY-166 (hard, Done), STY-183 (hard), STY-186 (hard)
- **Binding ADRs**: ADR-008, ADR-010, ADR-015 §Editing, §STY-166 amendments; ADR-017;
  ADR-019 §Platform operators
- **Suggested model**: Opus — scheduled purge-role database policy on
  `roadmaps_scratch_definer`, Cloud Run job wiring and non-intrusive expiry warning UX

## Summary

Implements `ADR-015`'s scratch retention lifecycle (Options 24 and 29): a scheduled API
CLI job running under `roadmaps_purge` marks private scratches untouched for 23 days
(`warned_at`) and deletes scratches untouched for 30 days via a dedicated
`roadmaps_scratch_definer` routine, while the editor shows a calm expiry warning banner on
any warned scratch so a Product Lead can save or discard it before expiry.

## Why this is a placeholder

The owner deferred the scheduled expiry job and 23-day warning banner from the initial
API-mode drafting and publishing rollout (`STY-183`–`STY-189`; owner, 2026-12-12, R1 #7a
& R2 #5a) so MVP delivery focuses on the core edit → scratch → shared draft → publish
workflow. `roadmap_scratches.warned_at` (`STY-143`, cleared on every `PUT …/scratch`) and
`roadmaps_scratch_definer` (`STY-166`) already leave clean room for this work. Promote to
`Needs grilling` (splitting into `EPC-026` job/API, `EPC-023` Cloud Scheduler wiring and
`EPC-027` warning UI) before production launch with real users.

## Rough shape of the work

_Not acceptance criteria._

- **API & DB (`EPC-026`)**: add cross-tenant `roadmaps_scratch_definer` expiry/warning
  routines callable only by `roadmaps_purge`, setting `warned_at` past 23 days of
  inactivity and deleting past 30 days; expose `warnedAt` / expiry date on
  `GET …/scratch`; add CLI entrypoint matching `STY-174`'s purge job pattern. Giving
  `roadmaps_scratch_definer` cross-tenant purge-caller-bounded RLS policies and
  `UPDATE (warned_at)` **amends `ADR-015` _STY-166 amendments_** (which currently bounds
  that role to tenant-scoped `TENANT_POLICY`, `DELETE` and column-scoped `SELECT`), and
  must keep `payload` strictly unreadable and the policy bounded to the purge caller
  (never `USING (true)` for general roles).
- **Editor (`EPC-027`)**: when a hydrated scratch carries `warnedAt`, show a calm notice
  stating when the private scratch will expire unless edited or saved to the shared draft,
  with complete English and Welsh copy.

## Decisions

- **D1** (owner, 2026-12-12, drafting and publishing planning R1 #7a & R2 #5a): record
  the 30-day scratch expiry scheduled job and 23-day editor warning as a persistent
  `Placeholder` outside the initial MVP rollout.
