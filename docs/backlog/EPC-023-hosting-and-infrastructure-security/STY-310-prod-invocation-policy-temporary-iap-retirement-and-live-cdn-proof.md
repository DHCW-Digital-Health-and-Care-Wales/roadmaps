# STY-310: `prod` invocation policy, temporary IAP retirement and deferred live CDN `200` proof

- **Status**: Needs grilling — promoted on owner direction that IAP is likely to remain
  active in `pre-prod` and `prod` (2026-12-30, `STY-265` grilling R1 #11 & R2 #3); gates
  `STY-121`'s `prod` application stack, `STY-122` and `EPC-028` (except `STY-329`, D5)
- **Type**: Feature + Docs
- **Area**: Infrastructure + CI/CD + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  [STY-258](../_archive/EPC-023-hosting-and-infrastructure-security/STY-258-live-pre-prod-bootstrap-provenance-digest-copy-and-edge-proof.md) (hard),
  [STY-291](../_archive/EPC-023-hosting-and-infrastructure-security/STY-291-temporary-iap-toggle-for-pre-prod-load-balancer-backends.md) (hard),
  `STY-261` (hard)
- **Binding ADRs**: ADR-017, ADR-018, ADR-020 §STY-120 amendments, ADR-021 §STY-120
  amendments
- **Delivered**: _(PR link in merge history)_

## Summary

Settles the long-term Cloud Run invocation and Load Balancer IAP posture ahead of `prod`
(`STY-121`, `STY-122`) and public-site switch-over (`EPC-028`), without blocking any
`pre-prod` editor delivery (`STY-261`, `STY-312`, `STY-265`–`STY-269`, `STY-313`, `STY-314`)
or `prod`'s initial bootstrap controls (`STY-312`, `STY-268`). If temporary IAP retires in
`pre-prod` (on `public-read` alone or on both backends, only while `pre-prod` holds zero
real data), executes the deferred anonymous public-read, Cloud CDN `200` cache-hit /
`?x=1`/`?x=2` normalisation, over-5-minute TTL wipe/invalidation and `STY-258` D10 raw-path
proofs; if IAP stays on `public-read` long-term, settles the alternative `apps/public-site`
sync architecture and amends `ADR-020` / `STY-121` D18.

## Open questions

- **Q1 (`prod` per-backend IAP scope — `STY-312` `iap_backends`)**: Which backends run
  behind IAP in `prod` (`STY-121` D18 still bars IAP in `prod` until amended here)?
  - (a) `iap_backends = ["editor"]` (recommended) — keeps `editor` behind IAP while leaving
    `public-read` anonymous behind Cloud CDN for `apps/public-site` (under Path A or an
    approved Path B invocation policy).
  - (b) `iap_backends = ["editor", "public-read"]` — puts both hosts behind IAP, disabling
    Cloud CDN on `public-read` and requiring Q2's alternative `apps/public-site` update
    mechanism.
  - (c) `iap_backends = []` — retires IAP on both backends under Path A/B.
- **Q2 (`apps/public-site` update approach if IAP stays on `public-read`)**: If `public-read`
  stays behind IAP (TBC per owner, 2026-12-30), how does `apps/public-site` receive
  published roadmaps instead of anonymous GitHub Actions fetches?
  - (a) Keep `public-read` anonymous under Q1(a) so `apps/public-site` stays unchanged
    (recommended).
  - (b) Authenticated publisher job inside Google Cloud pushing public-site data/PRs or
    triggering GitHub Actions, or a scoped shared credential (to design and threat-model
    when grilling this story if Q1(b) is chosen).
- **Q3 (Phase 2 Entra-only users under IAP)**: Google's managed IAP client admits only
  Google Workspace accounts (`wales.nhs.uk`), never Entra-only accounts (`EPC-028`). How
  should Phase 2 Entra users reach the editor if `editor` keeps IAP?
  - (a) Retire IAP on `editor` before Phase 2 Entra cut-over once an approved invocation
    policy exists (recommended) — keeps `ADR-018` single-layer auth and avoids `gcipSettings`.
  - (b) Add Workforce Identity / Identity Platform ahead of Phase 2 (requires updating
    `STY-312`'s `gcipSettings` policy check and re-evaluating IAP IAM enforcement).
  - (c) Require every Phase 2 user to hold a DHCW Google Workspace account alongside Entra.
- **Q4 (Invitation-link fragment redirect under IAP in `prod`)**: `STY-269`'s manual "sign
  in to IAP first before opening `#/invitations/accept?token=...`" workaround does not
  scale to real `prod` invites. How should `prod` handle invitation links if `editor` keeps
  IAP?
  - (a) Move invitation delivery to an IAP-safe landing/query or code-entry flow so an
    unauthenticated IAP redirect never drops or exposes the fragment token (recommended).
  - (b) Retire IAP on `editor` before opening `prod` to non-pilot admins.
- **Q5 (IAP session expiry UX in the editor)**: What should the editor do when an IAP
  session expires mid-edit while the application session is still valid?
  - (a) Detect IAP's session-expiry challenge/redirect in the API client and prompt the user
    to refresh IAP in a new tab without losing unsaved form edits (recommended, mirroring
    ADR-018's app-session re-sign-in UX).
  - (b) Reload the page on an IAP challenge (simpler, risks losing unsaved local form
    state).

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill once the invocation policy settles:_

- **Precondition before retiring IAP on `pre-prod`** (on `public-read` or both backends):
  `pre-prod` holds **zero real data** (either before `STY-269` step 4, or after `STY-269`
  step 6's reset and before `STY-328` creates `dhcw`; retiring IAP while real data sits in
  `pre-prod` requires explicit owner acceptance before exposing untested edge paths).
- **If IAP retires on `public-read` alone (`iap_backends = ["editor"]`, recommended) or on
  both backends (`iap_backends = []`)**:
  - **Path A**: follow `docs/operations/google-cloud-hosting.md` _Retire temporary IAP_
    for the target backend(s) (`public-read` alone under `["editor"]`, or both `editor` and
    `public-read` under `[]`), disabling IAP explicitly while Cloud Run invoker checks stay
    on, updating `iap_backends` / `temporary_iap_members`, and applying the reviewed saved
    plan restoring `invoker_iam_disabled = true` on the non-IAP backend(s) and Cloud CDN on
    `public-read` alone.
  - **Path B**: record the separately approved ADR amendment, implement and test the
    alternative Terraform invocation-policy changes (never assuming `invoker_iam_disabled
= true`), and verify the alternative invocation path before disabling IAP on the target
    backend(s) and re-enabling `public-read` Cloud CDN.
  - Run `STY-258` D12's deferred anonymous `public-read` `404` (unknown slug) and Cloud
    CDN backend-config proofs (`USE_ORIGIN_HEADERS`, `serve_while_stale = 0`,
    `include_query_string = false`).
  - Run `STY-258` D10 / D15's four raw-path probes (`/./health`, `/%2e/health`,
    `/x/../health` and `//api/v1/auth/sign-in` via `curl --path-as-is`), confirming each
    either matches its normalised form's Cloud Armor rule in `request-logs` (priority `100`
    `404` deny, or priority `2000` `429` under burst for `//api/v1/auth/sign-in`) or
    returns the application's `404` (restoring IAP on the affected backend and raising a
    defect if any probe bypasses its rule).
  - Prove live `200` `GET /api/v1/public/<tenant-slug>/roadmaps` (`Cache-Control: public,
max-age=300`), Cloud CDN cache hit, and `?x=1`/`?x=2` query-string normalisation:
    - if run before `STY-269` step 7 retires the clean reset, use a disposable smoke
      tenant and confirm post-reset `404` after more than five minutes (TTL expiry);
    - if run after `STY-269` step 7 (while `pre-prod` is empty, before `STY-328` creates
      `dhcw`), settle an independent synthetic fixture tenant and its clean-up strategy at
      grilling (verifying `200` cache hit, `?x=1`/`?x=2` normalisation and unknown-slug `404`
      here, and either proving publication disappearance — `200` with `roadmaps: []` — after
      unpublish and
      `gcloud compute url-maps invalidate-cdn-cache` on that fixture or handing the
      published-roadmap invalidation check to `EPC-028` once a published roadmap exists).
  - Update `STY-312`'s `iap_backends` expectation and remove retired backend accessor
    grants, while keeping `STY-312`'s permanent `iap.googleapis.com` API, `DATA_WRITE`
    audit config and IAP tamper alerts enabled in both `pre-prod` and `prod`.
  - Under `iap_backends = ["editor"]`, also deliver Q3–Q5's agreed editor-IAP controls and
    amend `STY-121` D18 / `ADR-021`.
- **If IAP remains on both `editor` and `public-read` (`iap_backends = ["editor",
"public-read"]`)**:
  - Grill and record the `ADR-020` / `ADR-021` / `STY-121` D18 amendment, Q2's
    `apps/public-site` sync redesign (removing the anonymous public-read Cloud CDN
    assumption), Q3–Q5's editor-IAP controls, and the four `STY-258` D10 raw-path probes
    against the agreed edge posture, keeping `STY-312`'s permanent IAP monitoring intact.

## Decisions

- **D1** (owner, 2026-12-30, `STY-261` grilling R1 #1a & R2 #2a, with Opus): split `STY-261`
  D4's deferred live Cloud CDN `200`, anonymous `404` and `STY-258` D10 raw-path proofs
  into this dedicated story so all `pre-prod` editor work (`STY-261`, `STY-265`–`STY-269`)
  completes with temporary IAP enabled. `STY-310` hard-gates `STY-121`'s `prod`
  application stack, `STY-122` and `EPC-028`, without blocking `prod`'s initial bootstrap
  controls in `STY-265`/`STY-268`; `pre-prod` retires temporary IAP only while holding
  zero real data (before `STY-269` step 4 or after its step 6 reset, unless the owner
  explicitly accepts otherwise), and `STY-121` D18 stands unless amended here.

- **D2** (owner, 2026-12-30, `STY-265` grilling R1 #11 & R2 #3, with Opus): promoted to
  `Needs grilling` because IAP is likely to remain active in `pre-prod` and `prod` (with
  possible future removal); `STY-312` models IAP as a per-backend `iap_backends` set with
  permanent IAP logging/alerts in both projects and GA `roles/iap.viewer` in
  `policy-check`, while `public-site` sync changes under IAP (e.g. GCP-to-GitHub push or
  scoped key) remain TBC and deferred to grilling this story ahead of `prod`.
- **D3** (agent, 2027-01-01): D1's second window to retire `pre-prod`'s temporary IAP, after
  `STY-269`'s reset, closes when `STY-328` creates the lasting `dhcw` tenant. `STY-328`
  settles whether it waits for this story, and whether IAP stays on there.
- **D4** (owner, 2027-01-02, `STY-328` D5): `STY-328` doesn't wait for this story, and
  `pre-prod` keeps temporary IAP on both hosts once it holds `dhcw`.
- **D5** (agent, 2027-01-02, from D4): the proofs here that need IAP off run before `STY-328`
  creates that tenant, and end by turning it back on, or run over its data only with the
  owner's explicit acceptance (D1). D1's gate on `EPC-028` leaves out `STY-329`, which
  `STY-328` needs.

## Out of scope

- Live `pre-prod` platform operator CLI proof and clean baseline reset (`STY-261`).
- `pre-prod` change control, backups, retention purges, alerts, PAM and temporary test
  tenant sign-in (`STY-265`–`STY-269`).
- `prod`'s initial `infra/bootstrap-env/` apply (`STY-312`) and shared alert/PAM bootstrap
  upgrade (`STY-268`).
