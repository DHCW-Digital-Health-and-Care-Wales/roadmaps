# STY-310: `prod` invocation policy, temporary IAP retirement and deferred live CDN `200` proof

- **Status**: Placeholder — split from `STY-261` grilling (2026-12-30, R1–R2, with Opus);
  promotes to `Needs grilling` once DHCW's long-term Cloud Run invocation policy is settled
  and before `STY-121`'s `prod` application stack starts
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-258](../_archive/EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  [STY-291](../_archive/EPC-023-hosting-and-infrastructure-security/STY-291-temporary-iap-toggle-for-pre-prod-load-balancer-backends.md) (hard),
  `STY-261` (hard)
- **Binding ADRs**: ADR-017, ADR-018, ADR-020 §STY-120 amendments, ADR-021 §STY-120
  amendments

## Summary

Settles the long-term Cloud Run invocation and Load Balancer IAP posture ahead of `prod`
(`STY-121`, `STY-122`) and public-site switch-over (`EPC-028`), without blocking any
`pre-prod` editor delivery (`STY-261`, `STY-265`–`STY-269`) or `prod`'s initial bootstrap
controls (`STY-265`, `STY-268`). If temporary IAP retires in `pre-prod` (only while
`pre-prod` holds zero real data), executes the deferred anonymous public-read, Cloud CDN
`200` cache-hit / `?x=1`/`?x=2` normalisation, over-5-minute TTL wipe/invalidation and
`STY-258` D10 raw-path proofs; if IAP must stay long-term, settles the alternative
`apps/public-site` sync architecture and amends `ADR-020` / `STY-121` D18.

## Why this is a placeholder

Promotes to `Needs grilling` once DHCW's GCP organisation administrators conclude whether:

1. **Path A (Cloud Run accepts `invoker_iam_disabled = true`)** or **Path B (an approved
   alternative anonymous invocation policy)**: `STY-291`'s temporary IAP bridge retires on
   empty `pre-prod` and `prod` launches with anonymous Cloud CDN-cached public read
   (`STY-121` D18 stands); or
2. **Long-term IAP stays**: Cloud Run / Load Balancer IAP must remain permanently enabled,
   requiring an alternative build-time `apps/public-site` sync mechanism (e.g. an
   authenticated publisher / static artifact export rather than anonymous GitHub Actions
   fetches to `public-read`), updated `ADR-020` / `STY-121` D18 decisions, and a revised
   proof plan for the deferred checks.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once the invocation policy settles:_

- **Precondition before retiring IAP on `pre-prod`**: `pre-prod` holds **zero real data**
  (either before `STY-269` step 4 or after `STY-269` step 6's reset; retiring IAP while
  real tester data sits in `pre-prod` requires explicit owner acceptance before exposing
  untested edge paths).
- **If temporary IAP retires on `pre-prod`**:
  - **Path A**: follow `docs/operations/google-cloud-hosting.md` _Retire temporary IAP_
    (confirm `validateOnly`, explicitly disable IAP on `editor` and `public-read` backends
    while Cloud Run invoker checks stay on, set `temporary_iap_members = null`, review and
    apply saved plan restoring `invoker_iam_disabled = true` and `public-read` Cloud CDN).
  - **Path B**: record the separately approved ADR amendment, implement and test the
    alternative Terraform invocation-policy changes (never assuming `invoker_iam_disabled
= true`), and verify the alternative invocation path before disabling IAP and
    re-enabling `public-read` Cloud CDN.
  - Run `STY-258` D12's deferred anonymous `public-read` `404` (unknown slug) and Cloud
    CDN backend-config proofs (`USE_ORIGIN_HEADERS`, `serve_while_stale = 0`,
    `include_query_string = false`).
  - Run `STY-258` D10 / D15's four raw-path probes (`/./health`, `/%2e/health`,
    `/x/../health` and `//api/v1/auth/sign-in` via `curl --path-as-is`), confirming each
    either matches its normalised form's Cloud Armor rule in `request-logs` (priority `100`
    `404` deny, or priority `2000` `429` under burst for `//api/v1/auth/sign-in`) or
    returns the application's `404` (restoring temporary IAP and raising a defect if any
    probe bypasses its rule).
  - Prove live `200` `GET /api/v1/public/<tenant-slug>/roadmaps` (`Cache-Control: public,
max-age=300`), Cloud CDN cache hit, and `?x=1`/`?x=2` query-string normalisation:
    - if run before `STY-269` step 7 retires the clean reset, use a disposable smoke
      tenant and confirm post-reset `404` after more than five minutes (TTL expiry);
    - if run after `STY-269` step 7 (while `pre-prod` is empty ahead of `STY-122`, which
      hard-depends on this story and reserves `dhcw` empty for Sheets import), settle an
      independent synthetic fixture tenant and its clean-up strategy at grilling (verifying
      `200` cache hit, `?x=1`/`?x=2` normalisation and unknown-slug `404` here, and either
      proving publication disappearance — `200` with `roadmaps: []` — after unpublish and
      `gcloud compute url-maps invalidate-cdn-cache` on that fixture or handing the
      published-roadmap invalidation check to `EPC-028` once a published roadmap exists).
  - Clean up any temporary `pre-prod` IAP alerts or `policy-check` allowances added in
    `STY-265`/`STY-268`.
- **If IAP remains long-term**:
  - Grill and record the `ADR-020` / `ADR-021` / `STY-121` D18 amendment and `EPC-028`
    public-site sync redesign (removing the anonymous public-read Cloud CDN assumption and
    proving the four `STY-258` D10 raw-path probes against the agreed edge posture).

## Decisions

- **D1** (owner, 2026-12-30, `STY-261` grilling R1 #1a & R2 #2a, with Opus): split `STY-261`
  D4's deferred live Cloud CDN `200`, anonymous `404` and `STY-258` D10 raw-path proofs
  into this dedicated story so all `pre-prod` editor work (`STY-261`, `STY-265`–`STY-269`)
  completes with temporary IAP enabled. `STY-310` hard-gates `STY-121`'s `prod`
  application stack, `STY-122` and `EPC-028`, without blocking `prod`'s initial bootstrap
  controls in `STY-265`/`STY-268`; `pre-prod` retires temporary IAP only while holding
  zero real data (before `STY-269` step 4 or after its step 6 reset, unless the owner
  explicitly accepts otherwise), and `STY-121` D18 stands unless amended here.

## Out of scope

- Live `pre-prod` platform operator CLI proof and clean baseline reset (`STY-261`).
- `pre-prod` change control, backups, retention purges, alerts, PAM and temporary test
  tenant sign-in (`STY-265`–`STY-269`).
- `prod`'s initial `infra/bootstrap-env/` apply (`STY-265`) and shared alert/PAM bootstrap
  upgrade (`STY-268`).
