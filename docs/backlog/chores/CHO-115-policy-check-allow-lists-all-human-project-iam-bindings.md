# CHO-115: `policy-check` allow-lists all non-service-account project IAM bindings in `pre-prod` and `prod`

- **Status**: Needs grilling — consider after `STY-121` for `pre-prod` and `prod`, where
  project access is more stable and restricted than `dev`
- **Type**: Chore
- **Area**: Infrastructure + Docs
- **Epic**: EPC-023-hosting-and-infrastructure-security
- **Depends on**:
  `STY-121`
  (hard — provisions `prod` and settles its bootstrap and `policy-check` topology;
  `pre-prod`'s `policy-check` comes first, in `STY-312`)
- **Binding ADRs**: ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

`policy_check.py` flags project IAM bindings only when their role holds one of nine
`WATCHED` permissions (plus public members and `dev-runtime`). Under PR #663's
zero-`roles/owner` workflow, 18 of the 19 temporary bootstrap roles — including
`secretmanager.admin`, `storage.admin`, `iap.settingsAdmin` and
`monitoring.alertPolicyEditor` — plus unexpected `projectIamAdmin`, `domain:` or
`principalSet://` grants pass unseen. Done makes `policy-check` in `pre-prod` and `prod`
require every non-`serviceAccount:` project binding to match private `operator_bindings`,
turning clean-up and IAM drift into a fail-closed, six-hourly guardrail without hardcoding
any role.

## Measurement

At commit `7ff7b3cc` (`origin/main`):

| Area                                                                                                  | Measurement                                                                                                                                                                                                                 | Verdict                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `infra/bootstrap/policy-check/policy_check.py`                                                        | `WATCHED` lists 9 permissions (`lines 47–60`); `check_policies` (`lines 152–181`) skips unwatched roles; `_role_permissions` (`lines 426–432`) returns `None` for roles above the project                                   | Require every non-`serviceAccount:` binding be declared; verify custom role level                                                                                                 |
| `docs/operations/google-cloud-hosting.md`                                                             | Lists 19 temporary bootstrap/verification roles and 6 additional alert-response containment roles (9 listed, 3 shared); only 4 (`serviceAccountUser`, `run.developer`, `run.admin`, `serviceAccountKeyAdmin`) hit `WATCHED` | Update `operator_bindings` definition and re-apply sequence once grilled                                                                                                          |
| `infra/bootstrap/policy-check.tf`, `infra/bootstrap/variables.tf`, `infra/tests/test_policy_check.py` | `operator_bindings` populates `expected.allowed.project`; `variables.tf:61` (`DEF-049`) rejects uppercase after the prefix; 34 unit tests cover `policy_check.py`                                                           | Add unit regressions for undeclared human, `domain:`, `principalSet://` & expired grants; widen `variables.tf` only if a standing `principal://`/`principalSet://` binding exists |

Re-measure after `STY-121` settles the `pre-prod` and `prod` bootstrap stacks, confirming
whether DHCW's standing platform-team custom roles are defined at project level or
organisation level.

## Acceptance criteria

_Candidate scenarios to confirm when grilling:_

### S1: Any undeclared non-`serviceAccount:` project binding fails `policy-check` closed

**Given** a `policy-check` run on an environment where strict project-binding
allow-listing is enabled
**When** the project IAM policy contains any member that is not a `serviceAccount:` —
including `user:`, `group:`, `domain:`, `principal://`, `principalSet://` (including
service-account principal sets) or `deleted:` — of any predefined or custom role, even one
holding no `WATCHED` permission or carrying an expired IAM condition, that does not match
an exact `(role, member)` entry in `expected.allowed.project`
**Then** `policy-check` fails naming the role and member, and promotion/deploy stays closed
**And** every standing human binding declared in private `operator_bindings` (operator
`roles/resourcemanager.projectIamAdmin` and standing platform-team project roles) passes.

### S2: Unit tests, runbook and ADR record stay in sync with the strict check

**Given** `infra/tests/test_policy_check.py`, `docs/operations/google-cloud-hosting.md`
and `docs/adr/ADR-021-deployments-run-keyless-in-google-cloud-build-and-cloud-deploy.md`
**When** `pnpm infra:verify` and `pnpm test:docs` run
**Then** unit tests cover undeclared `user:`, `group:`, `domain:`, `principalSet://` and
expired conditional grants of unwatched roles (such as `roles/secretmanager.admin`,
`roles/storage.admin` and `roles/resourcemanager.projectIamAdmin`), declared
`operator_bindings` passing, and zero DHCW-specific role names or identifiers in public
files
**And** the runbook updates its `operator_bindings` definition (step 5 and _Temporary
operator roles_) for strict environments to list every standing non-`serviceAccount:`
project grant, documents the Q4 temporary-role clean-up sequence across first bootstrap
(step 8), _Re-apply the bootstrap_ (step 6) and alert-response containment so `policy-check`
does not fail on unwatched temporary roles, notes platform-team binding churn, and amends
ADR-021 if `STY-121` has not already recorded `pre-prod`/`prod` `policy-check` rules.

## Open questions

- **Q1 (Target environments)**: Enable strict non-`serviceAccount:` project-binding
  allow-listing on `pre-prod` and `prod` alone, or on `dev` too?
  - (a) `pre-prod` and `prod` alone (recommended) — matches where access is stable and
    restricted while avoiding alert churn on `dev` from platform-team landing-zone changes.
  - (b) All three environments (`dev`, `pre-prod`, `prod`) — one uniform rule everywhere,
    requiring `dev`'s `operator_bindings` to declare every standing human grant.
- **Q2 (Non-human principals on `pre-prod` and `prod`)**: How should `policy-check` guard
  against an undeclared unwatched role (such as `roles/iam.serviceAccountAdmin` or
  `roles/secretmanager.admin`) granted to a `serviceAccount:`? Note that `WATCHED` is
  currently one shared constant across environments, so adding
  `resourcemanager.projects.setIamPolicy` globally would fail `dev` (whose runbook leaves
  `operator_bindings` as `[]` while operators hold `projectIamAdmin`) unless `dev`'s
  vars are updated or `WATCHED` is made per-environment.
  - (a) Require every non-service-agent project binding on `pre-prod` and `prod` — human
    or `serviceAccount:` alike — to match `expected.allowed.project`, with any standing
    platform-team service-account bindings declared in `operator_bindings` (recommended) —
    leaves `dev` untouched with no permission list to maintain. Also decide whether Google
    service agents stay exempt on any role (recording the residual risk that a leftover
    grant such as `roles/secretmanager.admin` on `gcp-sa-cloudbuild`, forbidden by
    `STY-121`, would pass) or are exempt only for their own service-agent roles with any
    extra role required to be declared.
  - (b) Add high-impact permissions (`resourcemanager.projects.setIamPolicy`,
    `iam.serviceAccounts.setIamPolicy`, `secretmanager.versions.access`,
    `secretmanager.secrets.setIamPolicy`, `iap.projects.updateSettings`) to a
    per-environment `WATCHED` set (or update `dev`'s `operator_bindings` first) — narrows
    the gap while keeping unwatched service-account roles allowed.
  - (c) Keep `WATCHED` unchanged and restrict this chore to non-`serviceAccount:`
    allow-listing alone.
- **Q3 (Standing platform-team roles, org-level custom roles and `group:` residual risk)**:
  Confirm how to handle DHCW's standing project bindings:
  - (a) Declare every standing `user:` binding explicitly in `operator_bindings`, treating
    cloud-team changes as an auditable alert signal, and require individual `user:` entries
    rather than `group:` (a declared `group:` hides membership changes from `policy-check`)
    (recommended). Also verify whether standing custom roles are project-level or
    organisation-level: `_role_permissions` returns `None` for roles above the project and
    fails closed before checking `allowed`, so an organisation-level custom role needs an
    explicit owner decision on whether an exact declared `(role, member)` may pass with
    its permissions unread while undeclared unreadable roles keep failing. If any standing
    binding uses `principal://` or `principalSet://` (whose paths contain uppercase segments
    such as `workloadIdentityPools`), widen `variables.tf:61`'s `DEF-049` validation for
    those paths while keeping case-sensitive matching.
  - (b) Accept declared `group:` bindings (recording membership opacity as a residual risk)
    or exempt named standing platform-team custom roles via private `bootstrap.tfvars.json`
    (less churn, weaker check on who holds those roles).
- **Q4 (Bootstrap, re-apply and incident-response sequence)**: Today first-bootstrap step 8
  (`infra-apply` -> `policy-check`), _Re-apply the bootstrap_ step 6
  (`policy-check-schedule`), and the alert-response containment order (`lines 649–652`)
  run `policy-check` while the operator still holds unwatched temporary roles, which would
  fail S1 by construction. How should `pre-prod`/`prod` sequence these operations?
  - (a) Remove every temporary operator role before running `policy-check` across all three
    workflows — completing read-only verification checks first, and either briefly
    re-granting `roles/cloudbuild.builds.editor` and `roles/iam.serviceAccountUser` only to
    queue `policy-check-schedule` (removing both immediately before the check executes) or
    waiting for the next scheduled run (recommended).
  - (b) Declare the session's temporary roles in `operator_bindings` for the duration of
    a planned re-apply and remove them in a follow-up apply — weaker: leftover temporary
    roles pass every check until the follow-up apply, which requires re-granting the same
    roles.
  - (c) Accept the `policy-check` failure and alert during a re-apply window as an
    expected signal, verifying clean-up with a final check afterwards.

## Decisions

- **D1** (owner, 2026-12-16, delivery chat): log as a backlog chore to consider for
  `pre-prod` and `prod`, where project access is more stable and restricted than `dev`.
- **D2** (owner, 2026-12-23): `STY-121`'s `pre-prod` half moved to `STY-265`, so where this
  record says `STY-121` settles or records `pre-prod`'s bootstrap and `policy-check` rules,
  read `STY-265`.
- **D3** (owner, 2026-12-24, `STY-268` D5, D7, D8, with Opus): `STY-265` applies `prod`'s
  initial `infra/bootstrap-env/`; strict allow-listing must handle PAM's org service agent,
  bounded-expiry PAM grants (refusing permanent/far-future ones), temporary standing
  `projectIamAdmin` until `STY-269`, effective job tags, zero project-tier tags and
  non-authoritative IAM.

- **D4** (agent, 2026-12-30, from `STY-265` D15): `STY-265`'s `pre-prod` `policy-check`
  and `prod` initial `infra/bootstrap-env/` work moved to `STY-312`, so where D2–D3 cite
  `STY-265` for `policy-check` or `prod` bootstrap, read `STY-312`.

## Out of scope

- Hardcoding `roles/resourcemanager.projectIamAdmin` as the sole permitted user role in
  `policy_check.py`: conflicts with standing platform-team project roles and would still
  fail to catch an unauthorised user being granted `roles/resourcemanager.projectIamAdmin`.
- Reading ancestor folder or organisation IAM policies from `policy-check` (remains
  out-of-band with DHCW's organisation administrators per ADR-021).
