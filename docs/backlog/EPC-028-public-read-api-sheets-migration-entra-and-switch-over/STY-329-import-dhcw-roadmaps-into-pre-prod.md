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
  expected jobs. Settle how its arguments are fixed and each run is traced to its operator
  (`TM-57`, `TM-58`), and its start right under `STY-268`'s tiers.
- **How it reads the Sheet**: `api-migrate`'s subnet has no route to the internet, so a job
  there can't fetch the Sheet. Settle whether it reads an archived export (`--input-dir`),
  which also records exactly what was imported, or gets a way out to Google Sheets.
- **Rehearsal**: an import can't be repeated or undone in a tenant, and no command deletes
  one. Prove a real write with the example CSVs (`fixtures/sheets`) in a disposable tenant
  before `STY-269`'s last reset, which removes it, and ideally before `STY-313`'s access
  review, so that review covers this job's grants. If this story is later than that reset,
  settle another way at grilling.
- **Before the real import**: a dry run of the export refuses nothing, or only what Q1
  accepts, and gives no `text.invisible_character` warning (`CHO-080`); `pre-prod` runs the
  changes _Owner decisions waiting_ sets before any real-data import (`DEF-065`, `STY-272`,
  `CHO-134`); and `CHO-149`'s signed-off pack covers the import.
- **Runbook**: the run, its checks, and recovery from a wrong import with `STY-266`'s
  point-in-time recovery, which also rolls back any other change made since.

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
