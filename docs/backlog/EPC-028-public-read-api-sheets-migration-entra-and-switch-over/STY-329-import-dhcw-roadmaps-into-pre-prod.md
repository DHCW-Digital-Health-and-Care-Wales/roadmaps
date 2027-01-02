# STY-329: Import DHCW's roadmaps into `pre-prod`

- **Status**: Needs grilling — brings `pre-prod`'s import forward from _Design_ item 4 so
  that colleagues join a filled tenant (owner, 2027-01-02)
- **Type**: Feature + Docs
- **Area**: Infrastructure + API + Docs
- **Epic**: EPC-028-public-read-api-sheets-migration-entra-and-switch-over
- **Depends on**:
  `STY-265` (hard — promotes the image the job runs),
  `STY-266` (hard — backups to go back to if a write is wrong),
  `STY-268` (hard — start rights and alerts for operator jobs)
- **Binding ADRs**: ADR-015 §STY-165 amendments, ADR-017, ADR-019 §Platform operators,
  ADR-021
- **Delivered**: _(PR link in merge history)_

## Summary

Lets an operator fill DHCW's `pre-prod` tenant with its roadmaps from Google Sheets, once,
before colleagues are invited (`STY-328`). The import itself is built and runs locally; this
story gives it a hosted job in `pre-prod`, rehearses it, and gets the Sheet ready. The result
is a copy: later edits to the Sheet don't reach it, and nothing done in `pre-prod` reaches
DHCW's public site. `STY-328` runs the real import, and `prod`'s waits for switch-over.

## Open questions

- **Q1 (rows the import refuses)**: In a dry run on 2027-01-02, the import refused 3 of the
  Sheet's 30 roadmaps, whose index rows name a tab that isn't there, and 11 of its 531 items:
  5 in "Vaccines" with no usable Horizon, and 6 in the roadmaps "TEST" and "Test 2". What
  happens to them?
  - (a) Correct the Sheet first (recommended) — the owner has those rows fixed or removed, and
    the test roadmaps taken out, until a dry run refuses nothing. `prod`'s import then starts
    clean too.
  - (b) Import the rest and leave them out (`--skip-quarantined`) — no work on the Sheet, but
    colleagues find those roadmaps and items missing, and the two test roadmaps present.

## Rough shape of the work

_Not acceptance criteria — candidate scope to grill:_

- **The job**: a Cloud Run Job in `pre-prod` that runs the production image's
  `roadmaps-import-sheets` as the migration service account, added to `policy-check`'s
  expected jobs. ADR-019 runs platform jobs under a service account and database role of their
  own, with no security setting taken from the environment, and this job would break both, so
  settle whether to amend it. Settle too how its arguments are fixed and each run is traced to
  its operator (`TM-57`, `TM-58`).
- **Starting it**: a start right that can't reach `api-migrate` (`STY-268` S1), and an alert on
  each run. `STY-328` removes the job and that right after the real import.
- **Before it is first applied in `pre-prod`**, rehearsal included: update
  `identity-threat-model.md` for the job, never §7, and have the owner record under its reopen
  rule that the job has been reviewed or is not material. If `STY-313`'s access review has
  already run, repeat the part that covers this job's grants, start right and input.
- **How it reads the Sheet**: the subnet `api-migrate` uses reaches only the database, not
  the internet or Google's storage, and the image holds no CSVs, so either source needs a new
  path. An archived export (`--input-dir`) is the likelier one, as it records exactly what was
  imported. Fetching the Sheet needs a way out to the internet, which amends ADR-021 for an
  identity that can act as the schema's owner. For an export, settle how the files reach the
  job, who can write them and how long they are kept. Either way, settle how a write is refused
  if the input has changed since its dry run, as the command reads and checks it afresh each
  time; where the dry run's report goes, since it holds cell contents, and who can read it; and
  when the new path closes. `CHO-149`'s pack needs these answers.
- **Rehearsal**: an import can't be repeated or undone in a tenant, and no command deletes
  one. Prove a real write with the example CSVs (`fixtures/sheets`) in a disposable tenant
  before `STY-269`'s last reset, which removes it. That tenant's Admin
  invitation is synthetic and never accepted, as the hosting runbook requires before real
  data. If this story is later than that reset, settle another way at grilling.
- **Runbook**: the run, the checks before and after it (`STY-328` step 4), and recovery from a
  wrong import with `STY-266`'s point-in-time recovery, which also rolls back any other change
  made since.

## Decisions

- **D1** (owner, 2027-01-02, `STY-328` Q2 (a)): import DHCW's roadmaps into `pre-prod` before
  colleagues are invited, in a new story that brings _Design_ item 4's job forward, over
  colleagues adding them by hand or the tenant staying empty until switch-over.
- **D2** (agent, 2027-01-02): this story delivers and rehearses the job, and `STY-328` runs it
  on `dhcw`, over running it here, because that tenant doesn't exist until `STY-328` creates
  it, after the last reset.

## Starting point

Audited at `386ae6e1b`. `STY-165` built the writer and its command, whose _Contract for
dependents_ gives the arguments, exit codes and settings. It refuses a tenant that holds any
list entry or roadmap, and publishes each roadmap whose `Enabled` is `Yes`.

## Out of scope

- `prod`'s import, the public site's switch to the API, and removing the importer (_Design_
  item 4).
- Keeping `pre-prod` in step with the Sheet, or carrying `pre-prod`'s edits to `prod`.
