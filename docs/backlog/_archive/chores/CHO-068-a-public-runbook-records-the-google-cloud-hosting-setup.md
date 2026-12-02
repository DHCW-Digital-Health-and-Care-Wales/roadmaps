# CHO-068: A public runbook records the Google Cloud hosting setup, with its identifiers kept private

- **Status**: Done
- **Type**: Docs
- **Area**: Docs + Infrastructure
- **Epic**: standalone (feeds EPC-023's `STY-119`, `STY-120` and `STY-121` runbooks)
- **Depends on**: PR #390 (hard: merge after it), whose `STY-119`, `STY-120`, `STY-121`,
  ADR-021, ADR-018 and threat-model §7 records the runbook follows
- **Binding ADRs**: ADR-021, ADR-018 (_EPC-023 amendments_), both from PR #390
- **Suggested model**: Sonnet — a runbook from steps already run and recorded
- **Delivered**: https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps/pull/394

## Summary

The `dev` project was changed by hand on 2026-12-02 (two APIs enabled, a throwaway IAP
service made and deleted), and nothing in the repository said so or gave the steps a
clean project needs before Terraform. `STY-119` owes a hosting runbook but is not yet
grilled. This repository is public, so that runbook must say what stays out of it.
Done: `docs/operations/google-cloud-hosting.md` sets the public/private rule and where
private values live, gives the bootstrap and IAP steps proven so far with placeholders,
and logs each hand-made change, for `STY-119`, `STY-120` and `STY-121` to complete.

## Measurement

At commit `728ad266`:

| Area                                | Measurement                                                                                          | Verdict |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- | ------- |
| Runbook for the hosting projects    | None; `docs/operations/google-cloud-setup.md` covers only the Sheets OAuth client                    | Add     |
| Record of hand-made project changes | None on `main`; the 2026-12-02 changes are only in PR #390 (its body and `STY-119`'s Starting point) | Add     |
| Identifiers in the repository       | `rg` for the `dev` project's ID and number, the organisation ID and the customer IDs: no match       | Keep    |

## Acceptance criteria

### S1: The runbook says what stays private, and where it lives instead

**Given** `docs/operations/google-cloud-hosting.md`
**Then** it lists what it may hold and what stays private, with D1's two private stores
**And** it holds no project ID or number, organisation, folder or customer ID, service
URL or email address, using placeholders instead

### S2: The bootstrap and IAP steps proven so far are in it

**Given** the runbook
**Then** it gives what DHCW's platform team provides, enabling the APIs with the check on
the default compute service account, creating IAP's service agent, and reaching `dev`
through IAP as `STY-119` D11 found it, each with a check that the step worked
**And** it says which stories complete each part

### S3: Hand-made changes are logged

**Given** the runbook
**Then** it logs the 2026-12-02 changes to `dev`, without identifiers

## Decisions

- **D1** (owner, 2026-12-02): values Terraform reads (a project's ID, the people IAP
  admits) go in a variables file in that project's private state bucket or in Secret
  Manager; values only people use (who approves, who holds the robot account,
  break-glass) go in DHCW's private governance record. The public runbook holds only
  "items that offer no/very little value to a threat actor".
- **D2** (owner, 2026-12-02): a chore starts the runbook now; `STY-119` completes it.

## Out of scope

- The Terraform state bucket, its service accounts and the Cloud Build GitHub connection:
  `STY-119` writes those steps.
- `pre-prod` and `prod` beyond how they differ: `STY-120` and `STY-121`.

## Delivery

### Departures

- The records PR #390 adds (`STY-119`, ADR-021) are cited by ID, not linked, since the
  link check runs on this branch's base; the PR merges after #390.
- The identifier search is a command in the runbook, not a failing check: a check fits
  once `infra/` exists, so `STY-119` adds it (Contract for dependents).

### Contract for dependents

- `STY-119`, `STY-120` and `STY-121` add their steps to
  `docs/operations/google-cloud-hosting.md` and strike through each _Changes made by hand_
  entry once Terraform adopts or removes it.
- Any change to the runbook is searched for identifiers before commit, as its _What
  stays out of this runbook_ says, commit message and pull request body included.
- `STY-119` adds a failing check over `infra/` and this runbook for the same identifier
  shapes, names who may write the private list of people IAP admits (by role in the
  runbook, by account in the private record) and turns on that store's Data Access audit
  logs, and links the record IDs the runbook cites (`STY-119` D13, PR #390).
- The promotion approver's account is named in DHCW's private governance record, the
  store `STY-121` D2 names.

### Scenario evidence

| Scenario | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1       | observed run: the runbook's search caught every private shape in a sample of real-format values (project number, email, `run.app` host, organisation path, customer ID, billing ID with and without its prefix, a 21-digit Google account ID, an OAuth secret) and no date; over the changed files it matched only the two placeholder addresses and its own pattern line                                                                                                                       |
| S2       | observed run, against `dev` on 2026-12-02, in the session `STY-119` D11 records: `services enable`, `beta services identity create`, `run deploy --iap`, `run services get-iam-policy`, `iap web add-iam-policy-binding` and `get-iam-policy`, `sign-jwt` with `curl`, `run services proxy` and `print-identity-token`, then read-only the compute account and project-role queries; `run services add-iam-policy-binding` is Google's documented form, not run, since `--iap` granted the role |
| S3       | the runbook's _Changes made by hand_                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
