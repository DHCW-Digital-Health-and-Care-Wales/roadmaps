# CHO-068: A public runbook records the Google Cloud hosting setup, with its identifiers kept private

- **Status**: Done
- **Type**: Docs
- **Area**: Docs + Infrastructure
- **Epic**: standalone (feeds EPC-023's `STY-119`, `STY-120` and `STY-121` runbooks)
- **Depends on**: none; it cites `STY-119` decisions recorded in PR #390
- **Binding ADRs**: ADR-021, ADR-018 (_EPC-023 amendments_), both from PR #390
- **Suggested model**: Sonnet — a runbook from steps already run and recorded
- **Delivered**: _(added once the PR is raised)_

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

| Area                                | Measurement                                                                                    | Verdict |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | ------- |
| Runbook for the hosting projects    | None; `docs/operations/google-cloud-setup.md` covers only the Sheets OAuth client              | Add     |
| Record of hand-made project changes | None; the 2026-12-02 changes appear only in PR #390's body                                     | Add     |
| Identifiers in the repository       | `rg` for the `dev` project's ID and number, the organisation ID and the customer IDs: no match | Keep    |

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

- Records that exist only on PR #390 (`STY-119`, ADR-021) are cited by ID, not linked,
  so the link check passes on `main` before that PR merges.

### Contract for dependents

- `STY-119`, `STY-120` and `STY-121` add their steps to
  `docs/operations/google-cloud-hosting.md` and strike through each _Changes made by hand_
  entry once Terraform adopts or removes it.
- Any change to the runbook is searched for identifiers before commit, as its _What
  stays out of this runbook_ says.

### Scenario evidence

- **S1**: the runbook's table and D1's two stores; `rg` over the new and changed files
  for the `dev` project's ID and number, the organisation ID, both customer IDs, `run.app`
  hosts and `@wales.nhs.uk` addresses finds none.
- **S2**: each command was run against `dev` on 2026-12-02 (PR #390, `STY-119` D11),
  except the check on the default compute service account's roles, run the same day.
- **S3**: the runbook's _Changes made by hand_.
